import { useRef, useState } from 'react'
import { useCalendario } from '../api/hooks'
import type { FiltrosRq, RqResumen } from '../api/tipos'
import { usePermisos } from '../ui/permisos'
import { IcFlecha } from '../ui/Iconos'
import { MESES, aISO, diasEntre, hoy, inicioSemana, periodo, sumarDias } from '../ui/fechas'
import { Avatar } from './Avatares'
import { useReprogramar } from './useReprogramar'

type Escala = 'dias' | 'semanas' | 'meses'
type Agrupar = 'responsable' | 'estado' | 'cliente'

/** px por día y cantidad de días visibles en cada escala. */
const ESCALAS: Record<Escala, { px: number; dias: number; nombre: string }> = {
  dias: { px: 40, dias: 28, nombre: 'Días' },
  semanas: { px: 14, dias: 98, nombre: 'Semanas' },
  meses: { px: 5, dias: 300, nombre: 'Meses' },
}

const ALTO_BARRA = 28
const SEPARACION = 6
const ANCHO_ETIQUETA = 190

interface Grupo {
  clave: string
  etiqueta: string
  nombrePersona?: string
  personaId?: number
  orden: number
  items: RqResumen[]
}

function agrupar(items: RqResumen[], por: Agrupar): Grupo[] {
  const mapa = new Map<string, Grupo>()
  const meter = (clave: string, etiqueta: string, orden: number, rq: RqResumen, persona?: string, personaId?: number) => {
    const g = mapa.get(clave) ?? { clave, etiqueta, nombrePersona: persona, personaId, orden, items: [] }
    g.items.push(rq)
    mapa.set(clave, g)
  }
  for (const rq of items) {
    if (por === 'responsable') {
      if (rq.responsables.length === 0) meter('~', 'Sin responsable', 9999, rq)
      for (const r of rq.responsables) meter(`u${r.usuarioId}`, r.nombre, 0, rq, r.nombre, r.usuarioId)
    } else if (por === 'estado') {
      meter(`e${rq.estado.id}`, rq.estado.nombre, rq.estado.orden, rq)
    } else {
      meter(rq.cliente ? `c${rq.cliente.id}` : '~', rq.cliente?.nombre ?? 'Sin cliente', rq.cliente ? 0 : 9999, rq)
    }
  }
  return [...mapa.values()].sort((a, b) => a.orden - b.orden || a.etiqueta.localeCompare(b.etiqueta, 'es'))
}

/** Carriles dentro de un grupo, medidos en días desde el inicio de la ventana. */
function carriles(items: RqResumen[], ini: Date): { rq: RqResumen; carril: number }[] {
  const ordenados = [...items].sort((a, b) => (a.fechaInicio ?? '').localeCompare(b.fechaInicio ?? '') || a.id - b.id)
  const ultimo: number[] = []
  return ordenados.map((rq) => {
    const p = periodo(rq)!
    const desde = diasEntre(ini, p.inicio)
    const hasta = diasEntre(ini, p.fin)
    let c = ultimo.findIndex((f) => f < desde)
    if (c < 0) {
      c = ultimo.length
      ultimo.push(0)
    }
    ultimo[c] = hasta
    return { rq, carril: c }
  })
}

interface Props {
  filtros: FiltrosRq
  onAbrir: (id: number) => void
}

/** Línea de tiempo (estilo Gantt): una barra por RQ, agrupada por responsable, estado o cliente. */
export function Cronograma({ filtros, onAbrir }: Props) {
  const permisos = usePermisos()
  const puedeAlgo = permisos.puedeFechar
  const [escala, setEscala] = useState<Escala>('dias')
  const [por, setPor] = useState<Agrupar>('responsable')
  const [ini, setIni] = useState(() => inicioSemana(sumarDias(hoy(), -7)))
  const { px, dias: nDias } = ESCALAS[escala]
  const fin = sumarDias(ini, nDias - 1)
  const { data, isFetching } = useCalendario(filtros, aISO(ini), aISO(fin))
  const reprogramar = useReprogramar()
  const hoyD = hoy()
  const programados = data?.programados ?? []
  const grupos = agrupar(programados, por)
  const ancho = nDias * px

  function mover(sentido: -1 | 1) {
    setIni((d) => sumarDias(d, sentido * Math.round(nDias / 2)))
  }
  function cambiarEscala(e: Escala) {
    setEscala(e)
    const dias = ESCALAS[e].dias
    setIni(e === 'dias' ? inicioSemana(sumarDias(hoyD, -7)) : sumarDias(hoyD, -Math.round(dias * 0.15)))
  }

  // Cabecera: meses (franjas) + marcas de día/semana
  const meses: { etiqueta: string; desde: number; largo: number }[] = []
  for (let i = 0; i < nDias; i++) {
    const d = sumarDias(ini, i)
    const etiqueta = `${MESES[d.getMonth()]!.slice(0, 3)} ${d.getFullYear()}`
    const ult = meses[meses.length - 1]
    if (ult && ult.etiqueta === etiqueta) ult.largo++
    else meses.push({ etiqueta, desde: i, largo: 1 })
  }
  const marcas: { i: number; texto: string; fuerte: boolean }[] = []
  for (let i = 0; i < nDias; i++) {
    const d = sumarDias(ini, i)
    if (escala === 'dias') marcas.push({ i, texto: `${'DLMMJVS'[d.getDay()]} ${d.getDate()}`, fuerte: d.getDay() === 1 })
    else if (escala === 'semanas' && d.getDay() === 1) marcas.push({ i, texto: String(d.getDate()), fuerte: true })
  }
  const lineaHoy = diasEntre(ini, hoyD)
  const hoyVisible = lineaHoy >= 0 && lineaHoy < nDias

  return (
    <div className="tarjeta flex min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex flex-wrap items-center gap-2 border-b border-borde px-4 py-3">
        <button className="btn-icono" aria-label="Ir atrás" onClick={() => mover(-1)}>
          <IcFlecha dir="izq" width={18} height={18} />
        </button>
        <button className="btn-icono" aria-label="Ir adelante" onClick={() => mover(1)}>
          <IcFlecha dir="der" width={18} height={18} />
        </button>
        <button className="btn" onClick={() => cambiarEscala(escala)}>
          Hoy
        </button>
        <div className="ml-2 flex rounded-lg border border-borde p-0.5" role="group" aria-label="Escala">
          {(Object.keys(ESCALAS) as Escala[]).map((e) => (
            <button
              key={e}
              aria-pressed={escala === e}
              onClick={() => cambiarEscala(e)}
              className={`rounded-md px-2.5 py-0.5 text-xs font-medium ${escala === e ? 'bg-primario text-white' : 'text-suave hover:text-texto'}`}
            >
              {ESCALAS[e].nombre}
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-xs text-suave">
          Agrupar por
          <select className="input w-auto py-0.5" value={por} onChange={(e) => setPor(e.target.value as Agrupar)}>
            <option value="responsable">Responsable</option>
            <option value="estado">Estado</option>
            <option value="cliente">Cliente</option>
          </select>
        </label>
        {isFetching && <span className="text-xs text-suave">Actualizando…</span>}
      </header>

      <div className="min-h-0 flex-1 overflow-auto">
        <div style={{ width: ANCHO_ETIQUETA + ancho }} className="relative">
          {/* cabecera fija arriba */}
          <div className="sticky top-0 z-20 flex border-b border-borde bg-tarjeta">
            <div className="sticky left-0 z-30 shrink-0 border-r border-borde bg-tarjeta" style={{ width: ANCHO_ETIQUETA }} />
            <div className="relative" style={{ width: ancho, height: 52 }}>
              {meses.map((m) => (
                <div
                  key={m.desde}
                  className="absolute top-0 truncate border-l border-borde px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-suave"
                  style={{ left: m.desde * px, width: m.largo * px, height: 26 }}
                >
                  {m.etiqueta}
                </div>
              ))}
              {marcas.map((m) => (
                <div
                  key={m.i}
                  className={`absolute truncate border-l px-1 text-[11px] ${m.fuerte ? 'border-borde' : 'border-borde/50'} ${
                    escala === 'dias' && sumarDias(ini, m.i).getTime() === hoyD.getTime() ? 'font-bold text-primario' : 'text-suave'
                  }`}
                  style={{ left: m.i * px, top: 28, width: escala === 'dias' ? px : px * 7, height: 22, lineHeight: '22px' }}
                >
                  {m.texto}
                </div>
              ))}
            </div>
          </div>

          {grupos.map((g) => {
            const filas = carriles(g.items, ini)
            const nCarriles = Math.max(1, ...filas.map((f) => f.carril + 1))
            const alto = nCarriles * (ALTO_BARRA + SEPARACION) + SEPARACION * 2
            return (
              <div key={g.clave} className="flex border-b border-borde/70" style={{ height: alto }}>
                <div
                  className="sticky left-0 z-10 flex shrink-0 items-start gap-2 border-r border-borde bg-tarjeta px-3 pt-3"
                  style={{ width: ANCHO_ETIQUETA }}
                >
                  {g.nombrePersona && <Avatar nombre={g.nombrePersona} usuarioId={g.personaId} tam={28} />}
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold">{g.etiqueta}</p>
                    <p className="text-[11px] text-suave">{g.items.length} RQ{g.items.length === 1 ? '' : 's'}</p>
                  </div>
                </div>
                <div
                  className="relative"
                  style={{
                    width: ancho,
                    backgroundImage: px >= 14 ? 'linear-gradient(to right, var(--c-borde) 1px, transparent 1px)' : undefined,
                    backgroundSize: px >= 14 ? `${px * (escala === 'dias' ? 1 : 7)}px 100%` : undefined,
                    opacity: 1,
                  }}
                >
                  {filas.map(({ rq, carril }) => (
                    <BarraRq
                      key={rq.id}
                      rq={rq}
                      ini={ini}
                      nDias={nDias}
                      px={px}
                      top={SEPARACION + carril * (ALTO_BARRA + SEPARACION)}
                      editable={permisos.puedeFechar}
                      onAbrir={onAbrir}
                      onReprogramar={reprogramar}
                    />
                  ))}
                </div>
              </div>
            )
          })}

          {hoyVisible && (
            <div
              aria-hidden
              className="pointer-events-none absolute z-[5] w-0.5 bg-primario/70"
              style={{ left: ANCHO_ETIQUETA + (lineaHoy + 0.5) * px, top: 52, bottom: 0 }}
            />
          )}

          {programados.length === 0 && !isFetching && (
            <p className="p-10 text-center text-sm text-suave" style={{ position: 'sticky', left: 0, width: '100%' }}>
              No hay RQs con fechas en este período.
            </p>
          )}
        </div>
      </div>

      <footer className="flex items-center gap-4 border-t border-borde px-4 py-2 text-xs text-suave">
        <span>{programados.length} RQ{programados.length === 1 ? '' : 's'} en este período</span>
        {(data?.sinFecha.length ?? 0) > 0 && <span>· {data!.sinFecha.length} sin fecha (prográmalos desde Calendario)</span>}
        {data?.truncado && <span className="text-aviso">· Hay más RQs de los que se muestran; usa los filtros.</span>}
        {puedeAlgo && <span className="ml-auto">Arrastra una barra para moverla · arrastra su borde derecho para cambiar la fecha fin</span>}
      </footer>
    </div>
  )
}

interface BarraProps {
  rq: RqResumen
  ini: Date
  nDias: number
  px: number
  top: number
  editable: boolean
  onAbrir: (id: number) => void
  onReprogramar: (rq: RqResumen, inicio: string | null, fin: string | null) => Promise<boolean>
}

/** Barra de un RQ. Arrastrar el cuerpo = mover; arrastrar el borde derecho = cambiar la fecha fin. */
function BarraRq({ rq, ini, nDias, px, top, editable, onAbrir, onReprogramar }: BarraProps) {
  const p = periodo(rq)!
  const [drag, setDrag] = useState<{ modo: 'mover' | 'redim'; dias: number } | null>(null)
  const origen = useRef({ x: 0, modo: 'mover' as 'mover' | 'redim', movido: false })

  const dInicio = (drag?.modo === 'mover' ? drag.dias : 0)
  const dFin = drag ? drag.dias : 0
  const inicio = sumarDias(p.inicio, dInicio)
  const fin = sumarDias(p.fin, dFin) < inicio ? inicio : sumarDias(p.fin, dFin)

  const i0 = diasEntre(ini, inicio)
  const i1 = diasEntre(ini, fin)
  if (i1 < 0 || i0 > nDias - 1) return null
  const left = Math.max(0, i0) * px
  const width = (Math.min(nDias - 1, i1) - Math.max(0, i0) + 1) * px
  const color = rq.estado.color

  function empezar(e: React.PointerEvent<HTMLElement>, modo: 'mover' | 'redim') {
    if (!editable || e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    origen.current = { x: e.clientX, modo, movido: false }
    setDrag({ modo, dias: 0 })
  }
  function arrastrar(e: React.PointerEvent<HTMLElement>) {
    if (!drag) return
    const dx = e.clientX - origen.current.x
    if (Math.abs(dx) > 3) origen.current.movido = true
    setDrag({ modo: origen.current.modo, dias: Math.round(dx / px) })
  }
  async function terminar(e: React.PointerEvent<HTMLElement>) {
    if (!drag) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    const { modo, dias } = drag
    setDrag(null)
    if (!origen.current.movido) {
      onAbrir(rq.id)
      return
    }
    if (dias === 0) return
    if (modo === 'mover') {
      await onReprogramar(rq, aISO(sumarDias(p.inicio, dias)), rq.fechaFin ? aISO(sumarDias(p.fin, dias)) : null)
    } else {
      const nuevoFin = sumarDias(p.fin, dias)
      await onReprogramar(rq, rq.fechaInicio, aISO(nuevoFin < p.inicio ? p.inicio : nuevoFin))
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      title={`${rq.codigo} · ${rq.titulo}\n${rq.fechaInicio} → ${rq.fechaFin ?? 'en curso'}`}
      onKeyDown={(e) => e.key === 'Enter' && onAbrir(rq.id)}
      onPointerDown={(e) => empezar(e, 'mover')}
      onPointerMove={arrastrar}
      onPointerUp={(e) => void terminar(e)}
      onClick={(e) => {
        if (!editable) onAbrir(rq.id)
        else e.stopPropagation()
      }}
      className={`absolute flex touch-none select-none items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-md px-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-primario ${
        editable ? 'cursor-grab' : 'cursor-pointer'
      } ${drag ? 'z-10 cursor-grabbing shadow-panel' : ''}`}
      style={{ left, width, top, height: ALTO_BARRA, backgroundColor: `${color}2e`, borderLeft: `3px solid ${color}`, color: 'var(--c-texto)' }}
    >
      <span className="font-mono text-[10px] opacity-70">{rq.codigo.slice(-4)}</span>
      <span className="truncate">{rq.titulo}</span>
      {editable && (
        <span
          aria-hidden
          className="absolute right-0 top-0 h-full w-2 cursor-ew-resize hover:bg-black/10"
          onPointerDown={(e) => empezar(e, 'redim')}
          onPointerMove={(e) => {
            e.stopPropagation() // si no, la barra padre también procesaría el evento (doble guardado)
            arrastrar(e)
          }}
          onPointerUp={(e) => {
            e.stopPropagation()
            void terminar(e)
          }}
        />
      )}
    </div>
  )
}
