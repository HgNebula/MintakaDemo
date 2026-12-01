import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useClientes, useFlujo, useHerramientas, useRqs, useUsuarios } from '../api/hooks'
import type { FiltrosRq } from '../api/tipos'
import { useAuth } from '../auth/AuthContext'
import { AvisoAtencion } from '../componentes/AvisoAtencion'
import { CalendarioMes } from '../componentes/CalendarioMes'
import { Cronograma } from '../componentes/Cronograma'
import { NuevoRqModal } from '../componentes/NuevoRqModal'
import { PanelRq, type Pestana } from '../componentes/PanelRq'
import { TablaRqs, TAMANOS_PAGINA } from '../componentes/TablaRqs'
import { TableroKanban } from '../componentes/TableroKanban'
import { Presentes, usePublicarVista, type VistaPresencia } from '../componentes/Presencia'
import { SelectorFondo } from '../componentes/SelectorFondo'
import { useFondo } from '../api/hooksExtra'
import { estiloFondo } from '../ui/fondo'
import { IcFiltro } from '../ui/Iconos'

type Vista = 'tabla' | 'kanban' | 'calendario' | 'cronograma'
const VISTAS: { id: Vista; nombre: string }[] = [
  { id: 'tabla', nombre: 'Tabla' },
  { id: 'kanban', nombre: 'Kanban' },
  { id: 'calendario', nombre: 'Calendario' },
  { id: 'cronograma', nombre: 'Cronograma' },
]

function vistaGuardada(): Vista {
  try {
    const v = localStorage.getItem('gestorrq.vista')
    return VISTAS.some((x) => x.id === v) ? (v as Vista) : 'tabla'
  } catch {
    return 'tabla'
  }
}

export function RqsPage() {
  const { usuario, puede } = useAuth()
  const [params, setParams] = useSearchParams()
  const [vista, setVista] = useState<Vista>(vistaGuardada)
  usePublicarVista(`rqs:${vista}` as VistaPresencia)
  const [busqueda, setBusqueda] = useState('')
  const [q, setQ] = useState('')
  const [clienteId, setClienteId] = useState<number | undefined>()
  const [herramientaId, setHerramientaId] = useState<number | undefined>()
  const [estadoId, setEstadoId] = useState<number | undefined>()
  const [responsableId, setResponsableId] = useState<number | undefined>()
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [soloMios, setSoloMios] = useState(false)
  const [pagina, setPagina] = useState(0)
  const [tamano, setTamano] = useState(TAMANOS_PAGINA[0]!)
  const [orden, setOrden] = useState('codigo') // el último RQ arriba (RQEC…192, 191, 190…)
  const [dir, setDir] = useState<'asc' | 'desc'>('desc')
  const [creando, setCreando] = useState(false)
  const [inicioNuevo, setInicioNuevo] = useState<string | undefined>()
  const [avanzados, setAvanzados] = useState(false)

  const { data: clientes = [] } = useClientes()
  const { data: herramientas = [] } = useHerramientas()
  const { data: flujo } = useFlujo()
  const { data: usuarios = [] } = useUsuarios()
  const { data: fondoGuardado } = useFondo()
  const estiloDeFondo = estiloFondo(fondoGuardado?.fondo)
  const panelSobreFondo = estiloDeFondo ? 'rounded-xl bg-tarjeta/90 px-4 py-3 shadow-[0_1px_3px_var(--c-sombra)] backdrop-blur' : ''

  // búsqueda con retardo para no consultar en cada tecla
  useEffect(() => {
    const t = window.setTimeout(() => {
      setQ(busqueda.trim())
      setPagina(0)
    }, 300)
    return () => window.clearTimeout(t)
  }, [busqueda])

  const responsableEfectivo = soloMios ? usuario?.id : responsableId
  const filtros: FiltrosRq = {
    q: q || undefined,
    clienteId: clienteId ? [clienteId] : undefined,
    herramientaId: herramientaId ? [herramientaId] : undefined,
    estadoId: estadoId ? [estadoId] : undefined,
    responsableId: responsableEfectivo,
    desde: desde || undefined,
    hasta: hasta || undefined,
  }
  const avanzadosActivos = [responsableId, desde, hasta].filter(Boolean).length

  const { data, isFetching } = useRqs({ ...filtros, pagina, tamano, orden, dir })

  const rqAbierto = params.get('rq') ? Number(params.get('rq')) : null
  const pestana = (params.get('pestana') as Pestana | null) ?? 'detalle'
  const abrir = (id: number, p?: Pestana) => setParams(p ? { rq: String(id), pestana: p } : { rq: String(id) })
  const cerrar = () => setParams({})

  function cambiarVista(v: Vista) {
    setVista(v)
    try {
      localStorage.setItem('gestorrq.vista', v)
    } catch {
      /* preferencia no persistida */
    }
  }

  const filtrar = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPagina(0)
  }

  function limpiarAvanzados() {
    setResponsableId(undefined)
    setDesde('')
    setHasta('')
    setPagina(0)
  }

  return (
    <div className="flex h-full flex-col p-6" style={estiloDeFondo}>
      <header className={`relative z-40 mb-4 flex flex-wrap items-center justify-between gap-3 ${panelSobreFondo}`}>
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Requerimientos</h1>
          <p className="text-sm text-suave">{data ? `${data.totalElementos} en total` : ' '}</p>
        </div>
        <div className="flex items-center gap-3">
          <Presentes />
          <SelectorFondo />
          <div className="flex rounded-lg border border-borde bg-tarjeta p-0.5" role="group" aria-label="Vista">
            {VISTAS.map((v) => (
              <button
                key={v.id}
                aria-pressed={vista === v.id}
                onClick={() => cambiarVista(v.id)}
                className={`rounded-md px-3 py-1 text-sm font-medium ${vista === v.id ? 'bg-primario text-white' : 'text-suave hover:text-texto'}`}
              >
                {v.nombre}
              </button>
            ))}
          </div>
          {puede('ADMIN', 'ANALISTA', 'COMERCIAL') && (
            <button className="btn btn-primario" onClick={() => { setInicioNuevo(undefined); setCreando(true) }}>
              + Nuevo RQ
            </button>
          )}
        </div>
      </header>
      <AvisoAtencion />

      <section className={`relative z-30 mb-4 flex flex-wrap items-center gap-2 ${panelSobreFondo}`}>
        <input
          className="input max-w-64"
          type="search"
          placeholder="Buscar código o título…"
          aria-label="Buscar"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <Filtro etiqueta="Cliente" valor={clienteId} opciones={clientes} onCambio={filtrar(setClienteId)} />
        <Filtro etiqueta="Herramienta" valor={herramientaId} opciones={herramientas} onCambio={filtrar(setHerramientaId)} />
        {vista !== 'kanban' && <Filtro etiqueta="Estado" valor={estadoId} opciones={flujo?.estados ?? []} onCambio={filtrar(setEstadoId)} />}
        <label className="flex cursor-pointer items-center gap-2 px-2 text-sm text-suave">
          <input type="checkbox" checked={soloMios} onChange={(e) => filtrar(setSoloMios)(e.target.checked)} className="accent-primario" />
          Solo mis RQs
        </label>
        {isFetching && <span className="text-xs text-suave">Actualizando…</span>}

        <div className="relative ml-auto">
          <button className="btn" aria-expanded={avanzados} onClick={() => setAvanzados((a) => !a)}>
            <IcFiltro /> Filtros avanzados
            {avanzadosActivos > 0 && (
              <span className="rounded-full bg-primario px-1.5 text-[11px] font-semibold text-white">{avanzadosActivos}</span>
            )}
          </button>
          {avanzados && (
            <PanelAvanzados onCerrar={() => setAvanzados(false)}>
              <div>
                <label className="etiqueta" htmlFor="f-resp">
                  Responsable
                </label>
                <select
                  id="f-resp"
                  className="input"
                  value={responsableId ?? ''}
                  disabled={soloMios}
                  onChange={(e) => filtrar(setResponsableId)(e.target.value ? Number(e.target.value) : undefined)}
                >
                  <option value="">Todos</option>
                  {usuarios.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="etiqueta" htmlFor="f-desde">
                    Inicio desde
                  </label>
                  <input id="f-desde" type="date" className="input" value={desde} onChange={(e) => filtrar(setDesde)(e.target.value)} />
                </div>
                <div>
                  <label className="etiqueta" htmlFor="f-hasta">
                    Inicio hasta
                  </label>
                  <input id="f-hasta" type="date" className="input" value={hasta} onChange={(e) => filtrar(setHasta)(e.target.value)} />
                </div>
              </div>
              <button className="btn w-full" onClick={limpiarAvanzados} disabled={avanzadosActivos === 0}>
                Limpiar filtros avanzados
              </button>
            </PanelAvanzados>
          )}
        </div>
      </section>

      {vista === 'calendario' ? (
        <CalendarioMes
          filtros={filtros}
          onAbrir={abrir}
          onNuevo={
            puede('ADMIN', 'ANALISTA', 'COMERCIAL')
              ? (fecha) => {
                  setInicioNuevo(fecha)
                  setCreando(true)
                }
              : undefined
          }
        />
      ) : vista === 'cronograma' ? (
        <Cronograma filtros={filtros} onAbrir={abrir} />
      ) : vista === 'tabla' ? (
        <TablaRqs
          datos={data}
          cargando={isFetching}
          orden={orden}
          dir={dir}
          tamano={tamano}
          onOrden={(o, d) => {
            setOrden(o)
            setDir(d)
            setPagina(0)
          }}
          onPagina={setPagina}
          onTamano={(t) => {
            setTamano(t)
            setPagina(0)
          }}
          onAbrir={abrir}
        />
      ) : (
        <TableroKanban filtros={{ ...filtros, estadoId: undefined }} onAbrir={abrir} onNuevo={puede('ADMIN', 'ANALISTA', 'COMERCIAL') ? () => { setInicioNuevo(undefined); setCreando(true) } : undefined} />
      )}

      {rqAbierto !== null && <PanelRq key={rqAbierto} id={rqAbierto} pestanaInicial={pestana} onCerrar={cerrar} />}
      {creando && (
        <NuevoRqModal
          inicioInicial={inicioNuevo}
          onCerrar={() => setCreando(false)}
          onCreado={(id) => {
            setCreando(false)
            abrir(id)
          }}
        />
      )}
    </div>
  )
}

function PanelAvanzados({ onCerrar, children }: { onCerrar: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onCerrar()
    }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [onCerrar])
  return (
    <div ref={ref} className="tarjeta absolute right-0 top-full z-30 mt-2 w-80 space-y-3 p-4 shadow-panel">
      {children}
    </div>
  )
}

function Filtro({
  etiqueta,
  valor,
  opciones,
  onCambio,
}: {
  etiqueta: string
  valor: number | undefined
  opciones: { id: number; nombre: string }[]
  onCambio: (v: number | undefined) => void
}) {
  return (
    <select
      className="input w-auto min-w-36"
      aria-label={etiqueta}
      value={valor ?? ''}
      onChange={(e) => onCambio(e.target.value ? Number(e.target.value) : undefined)}
    >
      <option value="">{etiqueta}: todos</option>
      {opciones.map((o) => (
        <option key={o.id} value={o.id}>
          {o.nombre}
        </option>
      ))}
    </select>
  )
}
