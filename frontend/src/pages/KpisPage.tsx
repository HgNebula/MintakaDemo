import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useKpis } from '../api/hooks'
import type { KpiCarga, KpiRq } from '../api/tipos'
import { AvisoAtencion } from '../componentes/AvisoAtencion'
import { ModalPersona, TarjetaPersona } from '../componentes/PersonaCarga'
import { usePublicarVista } from '../componentes/Presencia'
import { duracion } from '../ui/fases'
import { fechaCorta } from '../ui/formato'
import { IcAdvertencia } from '../ui/Iconos'
import { mensajeDeError } from '../ui/toast'

/** Indicadores del área de desarrollo: solo coordinador y administrador. Gráficos en SVG propio (respetan el tema claro/oscuro). */
export function KpisPage() {
  usePublicarVista('otra')
  const { data, isLoading, error, isFetching, refetch } = useKpis()

  if (isLoading) return <p className="p-8 text-suave">Calculando indicadores…</p>
  if (error || !data) return <p className="p-8 text-error">{mensajeDeError(error)}</p>

  const t = data.totales
  const saturados = data.cuellosDeBotella.personasSaturadas
  const estancados = data.cuellosDeBotella.soportesEstancados
  const hora = new Date(data.generadoEn).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Indicadores</h1>
          <p className="text-sm text-suave">Cómo va el área de desarrollo: quién está libre, quién está ocupado y dónde se acumula el trabajo.</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-suave">
          <span>Actualizado a las {hora}</span>
          <button className="btn" onClick={() => void refetch()} disabled={isFetching}>
            {isFetching ? 'Actualizando…' : 'Actualizar'}
          </button>
        </div>
      </div>

      <AvisoAtencion />
      {(saturados.length > 0 || t.vencidos > 0) && (
        <div className="tarjeta mb-5 flex items-start gap-3 border-l-4 !border-l-error p-4 text-sm" role="alert">
          <IcAdvertencia size={20} className="mt-0.5 shrink-0 text-error" />
          <div className="space-y-0.5">
            {saturados.map((p) => (
              <p key={p.usuarioId}>
                <b>Cuello de botella:</b> {p.nombre} tiene {p.activos} RQs activos (el límite cómodo es {data.limiteCarga}).
              </p>
            ))}
            {t.vencidos > 0 && (
              <p>
                <b>{t.vencidos}</b> {t.vencidos === 1 ? 'RQ pasó' : 'RQs pasaron'} su fecha de fin sin terminarse.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Tarjeta etiqueta="En curso" valor={t.activos} />
        <Tarjeta etiqueta="Sin asignar" valor={t.sinAsignar} tono={t.sinAsignar > 0 ? 'aviso' : undefined} ayuda="Pendientes" />
        <Tarjeta etiqueta="Vencidos" valor={t.vencidos} tono={t.vencidos > 0 ? 'error' : 'ok'} />
        <Tarjeta etiqueta="Vencen hoy o mañana" valor={t.porVencer} tono={t.porVencer > 0 ? 'aviso' : undefined} />
        <Tarjeta etiqueta="Terminados este mes" valor={t.terminadosMes} tono="ok" />
        <Tarjeta
          etiqueta="Soportes del mes"
          valor={t.soportesMes}
          tono={t.soportesEstancados > 0 ? 'error' : undefined}
          ayuda={
            t.soportesEstancados > 0
              ? `${t.soportesEstancados} estancado${t.soportesEstancados > 1 ? 's' : ''} (8 h o más)`
              : t.soportesMes > 0
                ? `${duracion(t.minutosSoporteMes)} en total`
                : 'ninguno registrado'
          }
        />
        <Tarjeta
          etiqueta="Entrega media"
          valor={t.tiempoMedioEntregaDias === null ? '—' : `${t.tiempoMedioEntregaDias} d`}
          ayuda={t.terminadosEnMuestra > 0 ? `${t.terminadosEnMuestra} terminados (90 días)` : 'sin terminados aún'}
        />
      </div>

      {estancados.length > 0 && (
        <div className="mb-6">
          <Seccion titulo={`Soportes estancados (${estancados.length})`} nota="Abiertos hace 8 horas o más: la persona puede estar trabada o haberlo olvidado abierto.">
            <ul className="divide-y divide-borde">
              {estancados.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                  <span className="min-w-0 truncate">
                    <b>{s.usuario}</b> · {s.titulo}
                  </span>
                  <span className={`shrink-0 font-medium ${s.critico ? 'text-error' : 'text-aviso'}`}>
                    {duracion(s.minutos)}
                    {s.critico ? ' · más de 1 día' : ''}
                  </span>
                </li>
              ))}
            </ul>
          </Seccion>
        </div>
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Seccion titulo="RQs por estado">
          <Donut partes={data.porEstado.map((e) => ({ etiqueta: e.nombre, valor: e.cantidad, color: e.color }))} />
        </Seccion>
        <Seccion titulo={`Carga por persona · ${t.libres} libres · ${t.saturados} saturados`} nota={`Carga = RQs en Asignado + En desarrollo.`}>
          <Carga carga={data.carga} limite={data.limiteCarga} />
        </Seccion>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Seccion titulo={`Vencidos (${t.vencidos})`}>
          <ListaRq filas={data.vencidos} vacio="Nada vencido." detalle={(r) => `${r.diasVencido} d de retraso · fin ${fechaCorta(r.fechaFin ?? null)}`} tono="error" />
        </Seccion>
        <Seccion titulo={`Vencen hoy o mañana (${t.porVencer})`}>
          <ListaRq filas={data.porVencer} vacio="Nada vence pronto." detalle={(r) => `vence ${r.vencePronto} · ${fechaCorta(r.fechaFin ?? null)}`} tono="aviso" />
        </Seccion>
        <Seccion titulo={`Sin movimiento hace más de ${data.cuellosDeBotella.diasSinMovimiento} días`} nota="Asignados o en desarrollo que nadie ha tocado.">
          <ListaRq filas={data.cuellosDeBotella.sinMovimiento} vacio="Todo se está moviendo." detalle={(r) => `${r.diasSinMovimiento} días sin cambios`} tono="aviso" />
        </Seccion>
      </div>
    </div>
  )
}

function Tarjeta({ etiqueta, valor, ayuda, tono }: { etiqueta: string; valor: number | string; ayuda?: string; tono?: 'ok' | 'aviso' | 'error' }) {
  const color = tono === 'error' ? 'text-error' : tono === 'aviso' ? 'text-aviso' : tono === 'ok' ? 'text-ok' : 'text-texto'
  return (
    <div className="tarjeta p-4">
      <p className="etiqueta">{etiqueta}</p>
      <p className={`font-display text-3xl font-bold leading-tight ${color}`}>{valor}</p>
      {ayuda && <p className="text-[11px] text-suave">{ayuda}</p>}
    </div>
  )
}

function Seccion({ titulo, nota, children }: { titulo: string; nota?: string; children: ReactNode }) {
  return (
    <section className="tarjeta flex flex-col p-4">
      <h2 className="font-display text-base font-bold">{titulo}</h2>
      {nota && <p className="mb-3 text-xs text-suave">{nota}</p>}
      <div className={`flex flex-1 flex-col ${nota ? '' : 'mt-3'}`}>{children}</div>
    </section>
  )
}

/** Dona hecha a mano con círculos SVG (sin librerías de gráficos): grande, centrada, con el total en el medio y la leyenda debajo. */
function Donut({ partes }: { partes: { etiqueta: string; valor: number; color: string }[] }) {
  const total = partes.reduce((s, p) => s + p.valor, 0)
  const R = 15.9155 // circunferencia = 100
  let acumulado = 0
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 py-2">
      <svg viewBox="0 0 42 42" className="aspect-square w-full max-w-[16rem] shrink-0" role="img" aria-label="RQs por estado">
        <circle cx="21" cy="21" r={R} fill="none" stroke="var(--color-elevado)" strokeWidth="5" />
        <g transform="rotate(-90 21 21)">
          {total > 0 &&
            partes
              .filter((p) => p.valor > 0)
              .map((p) => {
                const largo = (p.valor / total) * 100
                const el = <circle key={p.etiqueta} cx="21" cy="21" r={R} fill="none" stroke={p.color} strokeWidth="5" strokeDasharray={`${largo} ${100 - largo}`} strokeDashoffset={-acumulado} />
                acumulado += largo
                return el
              })}
        </g>
        <text x="21" y="20" textAnchor="middle" dominantBaseline="central" className="fill-current font-display text-[8.5px] font-bold">
          {total}
        </text>
        <text x="21" y="26.5" textAnchor="middle" dominantBaseline="central" className="fill-current text-[2.6px] uppercase tracking-widest opacity-60">
          RQs
        </text>
      </svg>
      <ul className="w-full max-w-xs space-y-1.5 text-sm">
        {partes.map((p) => (
          <li key={p.etiqueta} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: p.color }} />
            <span className="flex-1 truncate">{p.etiqueta}</span>
            <b>{p.valor}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}
/** Una tarjeta por persona (avatar con anillo de capacidad): al pulsarla se abre el detalle de su trabajo. */
function Carga({ carga, limite }: { carga: KpiCarga[]; limite: number }) {
  const [abierta, setAbierta] = useState<number | null>(null)
  const [libresPrimero, setLibresPrimero] = useState(true)
  if (carga.length === 0) return <p className="text-sm text-suave">No hay desarrolladores registrados.</p>
  const orden = [...carga].sort((a, b) => (libresPrimero ? a.activos - b.activos : b.activos - a.activos) || a.nombre.localeCompare(b.nombre))
  const seleccionada = carga.find((c) => c.usuarioId === abierta)
  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-xs text-suave">
        <span>Pulsa a una persona para ver su trabajo y asignarle RQs.</span>
        <button className="underline hover:text-texto" onClick={() => setLibresPrimero((v) => !v)}>
          {libresPrimero ? 'Más libres primero' : 'Más cargados primero'}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {orden.map((c) => (
          <TarjetaPersona key={c.usuarioId} c={c} limite={limite} onAbrir={() => setAbierta(c.usuarioId)} />
        ))}
      </div>
      <p className="mt-3 text-[11px] text-suave">
        El anillo se llena con sus RQs activos frente al límite de {limite}: verde = tiene capacidad, ámbar = al límite, rojo = saturado.
      </p>
      {seleccionada && <ModalPersona c={seleccionada} limite={limite} onCerrar={() => setAbierta(null)} />}
    </div>
  )
}

function ListaRq({ filas, vacio, detalle, tono }: { filas: KpiRq[]; vacio: string; detalle: (r: KpiRq) => string; tono: 'error' | 'aviso' }) {
  if (filas.length === 0) return <p className="text-sm text-suave">{vacio}</p>
  return (
    <ul className="divide-y divide-borde">
      {filas.map((r) => (
        <li key={r.id} className="py-2">
          <Link to={`/?rq=${r.id}`} className="block rounded px-1 hover:bg-elevado">
            <p className="flex items-center gap-2 text-[13px]">
              <span className="font-mono text-xs font-medium text-codigo">{r.codigo}</span>
              <span className="truncate">{r.titulo}</span>
            </p>
            <p className="text-xs">
              <span className={tono === 'error' ? 'text-error' : 'text-aviso'}>{detalle(r)}</span>
              <span className="text-suave"> · {r.responsables.length ? r.responsables.map((x) => x.nombre).join(', ') : 'sin responsable'}</span>
            </p>
          </Link>
        </li>
      ))}
    </ul>
  )
}
