import { useRef, useState } from 'react'
import { useCalendario } from '../api/hooks'
import type { FiltrosRq, RqResumen } from '../api/tipos'
import { usePermisos } from '../ui/permisos'
import { IcFlecha } from '../ui/Iconos'
import { DIAS_SEMANA, MESES, aISO, diasEntre, hoy, inicioSemana, mismoDia, periodo, sumarDias } from '../ui/fechas'
import { useReprogramar } from './useReprogramar'

interface Props {
  filtros: FiltrosRq
  onAbrir: (id: number) => void
  /** Doble clic en un día vacío: crear un RQ que empiece ese día. */
  onNuevo?: (fechaISO: string) => void
}

interface Segmento {
  rq: RqResumen
  col: number
  span: number
  contIzq: boolean
  contDer: boolean
  carril: number
}

const ALTO_BARRA = 22
const SEPARACION = 4
const CABECERA_DIA = 28

/** Reparte los RQs de una semana en "carriles" para que no se pisen (como Google Calendar). */
function segmentosDeSemana(items: RqResumen[], semIni: Date): { segs: Segmento[]; carriles: number } {
  const semFin = sumarDias(semIni, 6)
  const segs: Segmento[] = []
  for (const rq of items) {
    const p = periodo(rq)
    if (!p || p.fin < semIni || p.inicio > semFin) continue
    const ini = p.inicio < semIni ? semIni : p.inicio
    const fin = p.fin > semFin ? semFin : p.fin
    segs.push({ rq, col: diasEntre(semIni, ini), span: diasEntre(ini, fin) + 1, contIzq: p.inicio < semIni, contDer: p.fin > semFin, carril: 0 })
  }
  segs.sort((a, b) => a.col - b.col || b.span - a.span || a.rq.id - b.rq.id)
  const ultimaColumna: number[] = []
  for (const s of segs) {
    let c = ultimaColumna.findIndex((f) => f < s.col)
    if (c < 0) {
      c = ultimaColumna.length
      ultimaColumna.push(0)
    }
    ultimaColumna[c] = s.col + s.span - 1
    s.carril = c
  }
  return { segs, carriles: ultimaColumna.length }
}

/** Lo que se está arrastrando: un RQ ya programado (con el desfase del día agarrado) o uno sin fecha. */
interface Arrastre {
  rq: RqResumen
  desfaseDias: number
  sinFecha: boolean
}

export function CalendarioMes({ filtros, onAbrir, onNuevo }: Props) {
  const permisos = usePermisos()
  // Para los textos de ayuda: ¿esta persona puede reprogramar algún RQ? (cada barra comprueba el suyo)
  const puedeAlgo = permisos.puedeFechar
  const reprogramar = useReprogramar()
  const [mes, setMes] = useState(() => new Date(hoy().getFullYear(), hoy().getMonth(), 1))
  const arrastre = useRef<Arrastre | null>(null)
  const [sobre, setSobre] = useState<{ semana: number; col: number } | null>(null)

  const primerDia = inicioSemana(mes)
  const ultimoDelMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 0)
  const semanas = Math.ceil((diasEntre(primerDia, ultimoDelMes) + 1) / 7)
  const { data, isFetching } = useCalendario(filtros, aISO(primerDia), aISO(sumarDias(primerDia, semanas * 7 - 1)))
  const programados = data?.programados ?? []
  const sinFecha = data?.sinFecha ?? []
  const hoyD = hoy()

  async function soltar(dia: Date) {
    const a = arrastre.current
    arrastre.current = null
    setSobre(null)
    if (!a) return
    if (a.sinFecha) {
      await reprogramar(a.rq, aISO(dia), null)
      return
    }
    const p = periodo(a.rq)
    if (!p) return
    const nuevoInicio = sumarDias(dia, -a.desfaseDias)
    const delta = diasEntre(p.inicio, nuevoInicio)
    if (delta === 0) return
    await reprogramar(a.rq, aISO(nuevoInicio), a.rq.fechaFin ? aISO(sumarDias(p.fin, delta)) : null)
  }

  const titulo = `${MESES[mes.getMonth()]![0]!.toUpperCase()}${MESES[mes.getMonth()]!.slice(1)} ${mes.getFullYear()}`

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <div className="tarjeta flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex items-center gap-2 border-b border-borde px-4 py-3">
          <button className="btn-icono" aria-label="Mes anterior" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}>
            <IcFlecha dir="izq" width={18} height={18} />
          </button>
          <button className="btn-icono" aria-label="Mes siguiente" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}>
            <IcFlecha dir="der" width={18} height={18} />
          </button>
          <h2 className="mx-2 font-display text-lg font-bold">{titulo}</h2>
          <button className="btn" onClick={() => setMes(new Date(hoyD.getFullYear(), hoyD.getMonth(), 1))}>
            Hoy
          </button>
          {isFetching && <span className="text-xs text-suave">Actualizando…</span>}
          {data?.truncado && <span className="text-xs text-aviso">Hay más RQs de los que se muestran; usa los filtros.</span>}
          {puedeAlgo && <span className="ml-auto hidden text-xs text-suave lg:block">Arrastra una barra para mover el RQ · doble clic en un día para crear uno</span>}
        </header>

        <div className="grid grid-cols-7 border-b border-borde bg-elevado/50">
          {DIAS_SEMANA.map((d) => (
            <div key={d} className="px-2 py-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-suave">
              {d}
            </div>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {Array.from({ length: semanas }, (_, w) => {
            const semIni = sumarDias(primerDia, w * 7)
            const { segs, carriles } = segmentosDeSemana(programados, semIni)
            const alto = Math.max(110, CABECERA_DIA + carriles * (ALTO_BARRA + SEPARACION) + 10)
            const columnaDe = (e: React.DragEvent<HTMLDivElement>) => {
              const r = e.currentTarget.getBoundingClientRect()
              return Math.min(6, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * 7)))
            }
            return (
              <div
                key={w}
                className="relative border-b border-borde/70"
                style={{ height: alto }}
                onDragOver={(e) => {
                  if (!arrastre.current) return
                  e.preventDefault()
                  const col = columnaDe(e)
                  if (sobre?.semana !== w || sobre.col !== col) setSobre({ semana: w, col })
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  void soltar(sumarDias(semIni, columnaDe(e)))
                }}
              >
                <div className="absolute inset-0 grid grid-cols-7">
                  {Array.from({ length: 7 }, (_, c) => {
                    const dia = sumarDias(semIni, c)
                    const esHoy = mismoDia(dia, hoyD)
                    const fueraDeMes = dia.getMonth() !== mes.getMonth()
                    const resaltado = sobre?.semana === w && sobre.col === c
                    return (
                      <div
                        key={c}
                        className={`border-r border-borde/70 px-1.5 pt-1 last:border-r-0 ${fueraDeMes ? 'bg-elevado/50' : ''} ${resaltado ? '!bg-primario/10' : ''}`}
                        onDoubleClick={() => onNuevo?.(aISO(dia))}
                      >
                        <span
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${
                            esHoy ? 'bg-primario text-white' : fueraDeMes ? 'text-suave/60' : 'text-texto'
                          }`}
                        >
                          {dia.getDate() === 1 ? `${dia.getDate()} ${MESES[dia.getMonth()]!.slice(0, 3)}` : dia.getDate()}
                        </span>
                      </div>
                    )
                  })}
                </div>

                {segs.map((s) => {
                  const color = s.rq.estado.color
                  const p = periodo(s.rq)!
                  return (
                    <div
                      key={s.rq.id}
                      role="button"
                      tabIndex={0}
                      draggable={permisos.puedeFechar}
                      title={`${s.rq.codigo} · ${s.rq.titulo}${s.rq.responsables.length ? ' — ' + s.rq.responsables.map((r) => r.nombre).join(', ') : ''}`}
                      onClick={() => onAbrir(s.rq.id)}
                      onKeyDown={(e) => e.key === 'Enter' && onAbrir(s.rq.id)}
                      onDragStart={(e) => {
                        const barra = e.currentTarget.getBoundingClientRect()
                        const fila = e.currentTarget.parentElement!.getBoundingClientRect()
                        const ancho = fila.width / 7
                        const dentro = Math.max(0, Math.floor((e.clientX - barra.left) / ancho))
                        const diaAgarrado = sumarDias(semIni, s.col + dentro)
                        arrastre.current = { rq: s.rq, desfaseDias: diasEntre(p.inicio, diaAgarrado), sinFecha: false }
                        e.dataTransfer.setData('text/plain', String(s.rq.id))
                        e.dataTransfer.effectAllowed = 'move'
                      }}
                      onDragEnd={() => {
                        arrastre.current = null
                        setSobre(null)
                      }}
                      className={`absolute flex items-center gap-1 overflow-hidden whitespace-nowrap px-1.5 text-[11px] font-medium leading-none outline-none focus-visible:ring-2 focus-visible:ring-primario ${
                        permisos.puedeFechar ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                      } ${s.contIzq ? 'rounded-l-none' : 'rounded-l-md'} ${s.contDer ? 'rounded-r-none' : 'rounded-r-md'}`}
                      style={{
                        left: `calc(${(s.col / 7) * 100}% + ${s.contIzq ? 0 : 3}px)`,
                        width: `calc(${(s.span / 7) * 100}% - ${(s.contIzq ? 0 : 3) + (s.contDer ? 0 : 3)}px)`,
                        top: CABECERA_DIA + s.carril * (ALTO_BARRA + SEPARACION),
                        height: ALTO_BARRA,
                        backgroundColor: `${color}26`,
                        color: 'var(--c-texto)',
                        borderLeft: s.contIzq ? 'none' : `3px solid ${color}`,
                      }}
                    >
                      {s.contIzq && <IcFlecha dir="izq" width={12} />}
                      <span className="font-mono text-[10px] opacity-70">{s.rq.codigo.slice(-4)}</span>
                      <span className="truncate">{s.rq.titulo}</span>
                      {s.contDer && <IcFlecha dir="der" width={12} className="ml-auto shrink-0" />}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>

      <aside className="tarjeta flex w-64 shrink-0 flex-col overflow-hidden" aria-label="RQs sin fecha">
        <header className="border-b border-borde px-4 py-3">
          <h3 className="font-display text-sm font-bold">Sin fecha</h3>
          <p className="text-xs text-suave">
            {sinFecha.length} RQ{sinFecha.length === 1 ? '' : 's'}
            {puedeAlgo ? ' · arrástralos a un día para programarlos' : ''}
          </p>
        </header>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
          {sinFecha.map((rq) => (
            <li
              key={rq.id}
              draggable={permisos.puedeFechar}
              onDragStart={(e) => {
                arrastre.current = { rq, desfaseDias: 0, sinFecha: true }
                e.dataTransfer.setData('text/plain', String(rq.id))
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragEnd={() => {
                arrastre.current = null
                setSobre(null)
              }}
              onClick={() => onAbrir(rq.id)}
              className={`rounded-lg border border-borde bg-tarjeta p-2.5 text-[13px] hover:border-primario/50 ${permisos.puedeFechar ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
            >
              <p className="font-mono text-[11px] font-medium text-codigo">{rq.codigo}</p>
              <p className="line-clamp-2 font-medium">{rq.titulo}</p>
            </li>
          ))}
          {sinFecha.length === 0 && <li className="p-3 text-center text-xs text-suave">Todos los RQs tienen fecha.</li>}
        </ul>
      </aside>
    </div>
  )
}
