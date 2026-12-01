import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { usePaginaAcciones, usePaginas, type AmbitoPagina, type PaginaResumen } from '../api/hooksExtra'
import { PaginaEditor } from '../componentes/PaginaEditor'
import { usePublicarVista } from '../componentes/Presencia'
import { PLANTILLAS } from '../editor/plantillas'
import { IcCandado, IcDocumento, IcGrupo, IcClip } from '../ui/Iconos'
import { IconoPagina } from '../ui/IconosPagina'
import { mensajeDeError, toast } from '../ui/toast'

/** Espacio de documentación estilo Notion: páginas privadas, compartidas y las notas de los RQs. */
export function DocumentosPage() {
  const { id } = useParams()
  usePublicarVista('docs')
  const navigate = useNavigate()
  const { crear } = usePaginaAcciones()
  const [busqueda, setBusqueda] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => {
    const t = window.setTimeout(() => setQ(busqueda.trim()), 300)
    return () => window.clearTimeout(t)
  }, [busqueda])

  const buscando = q.length > 0
  const { data: resultados = [] } = usePaginas({ q }, buscando)
  const { data: privadas = [] } = usePaginas({ ambito: 'PRIVADA' }, !buscando)
  const { data: compartidas = [] } = usePaginas({ ambito: 'COMPARTIDA' }, !buscando)
  const { data: deRqs = [] } = usePaginas({ ambito: 'RQ' }, !buscando)
  const abierta = id ? Number(id) : null

  async function nueva(ambito: AmbitoPagina, plantilla: (typeof PLANTILLAS)[number]['id'] = 'blanco') {
    const pl = PLANTILLAS.find((p) => p.id === plantilla)!
    try {
      const r = await crear.mutateAsync({ titulo: pl.titulo(), icono: pl.icono, ambito, contenido: pl.contenido() })
      navigate(`/documentos/${r.pagina.id}`)
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  return (
    <div className="flex h-full">
      <aside className="flex w-72 shrink-0 flex-col border-r border-borde bg-lateral">
        <div className="p-3">
          <input
            className="input"
            type="search"
            placeholder="Buscar en documentos…"
            aria-label="Buscar documentos"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2 pb-4">
          {buscando ? (
            <Seccion titulo={`Resultados (${resultados.length})`} paginas={resultados} abierta={abierta} mostrarRq />
          ) : (
            <>
              <Seccion icono={<IcCandado size={13} />} titulo="Privado" paginas={privadas} abierta={abierta} onNueva={() => void nueva('PRIVADA')} vacio="Tu bloc de notas personal. Solo tú lo ves." />
              <Seccion icono={<IcGrupo size={13} />} titulo="Compartido" paginas={compartidas} abierta={abierta} onNueva={() => void nueva('COMPARTIDA')} vacio="Páginas visibles para todo el equipo." />
              <Seccion icono={<IcClip size={13} />} titulo="Notas de RQs" paginas={deRqs} abierta={abierta} mostrarRq vacio="Se crean desde la pestaña Notas de cada RQ." />
            </>
          )}
        </div>
      </aside>

      <section className="min-w-0 flex-1 overflow-y-auto">
        {abierta !== null ? (
          <PaginaEditor key={abierta} id={abierta} onEliminada={() => navigate('/documentos')} />
        ) : (
          <div className="mx-auto max-w-2xl px-6 py-16 text-center">
            <IcDocumento size={56} className="mx-auto text-primario" />
            <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight">Documentación</h1>
            <p className="mt-2 text-suave">
              Escribe como en Notion: presiona <kbd className="rounded border border-borde bg-elevado px-1.5">/</kbd> para insertar bloques.
              Las notas de cada RQ viven en su pestaña «Notas».
            </p>
            <div className="mt-8 grid gap-3 text-left sm:grid-cols-2">
              <button className="tarjeta p-4 hover:border-primario/50" onClick={() => void nueva('PRIVADA')}>
                <IcCandado size={26} className="text-primario" />
                <span className="mt-2 block font-display font-bold">Bloc de notas privado</span>
                <span className="text-xs text-suave">Solo tú lo ves.</span>
              </button>
              <button className="tarjeta p-4 hover:border-primario/50" onClick={() => void nueva('PRIVADA', 'reunion')}>
                <IconoPagina icono="mi:event-note:#D91B24" size={26} />
                <span className="mt-2 block font-display font-bold">Notas de reunión</span>
                <span className="text-xs text-suave">Con la plantilla de reunión (privada).</span>
              </button>
              <button className="tarjeta p-4 hover:border-primario/50" onClick={() => void nueva('COMPARTIDA', 'tecnica')}>
                <IconoPagina icono="mi:extension:#2563EB" size={26} />
                <span className="mt-2 block font-display font-bold">Especificación compartida</span>
                <span className="text-xs text-suave">Visible para todo el equipo.</span>
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

function Seccion({
  titulo,
  icono,
  paginas,
  abierta,
  onNueva,
  vacio,
  mostrarRq,
}: {
  titulo: string
  icono?: React.ReactNode
  paginas: PaginaResumen[]
  abierta: number | null
  onNueva?: () => void
  vacio?: string
  mostrarRq?: boolean
}) {
  return (
    <div>
      <div className="flex items-center justify-between px-2 py-1">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-suave">
          {icono}
          {titulo}
        </h2>
        {onNueva && (
          <button className="rounded px-1.5 text-lg leading-none text-suave hover:bg-elevado hover:text-texto" aria-label={`Nueva página en ${titulo}`} onClick={onNueva}>
            +
          </button>
        )}
      </div>
      <ul>
        {paginas.map((p) => (
          <li key={p.id}>
            <Link
              to={`/documentos/${p.id}`}
              className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] ${abierta === p.id ? 'bg-primario/10 font-medium text-primario' : 'hover:bg-elevado'}`}
            >
              <IconoPagina icono={p.icono} size={18} className={`shrink-0 ${p.icono ? '' : 'text-suave'}`} />
              <span className="min-w-0 flex-1 truncate">{p.titulo}</span>
              {mostrarRq && p.rqCodigo && <span className="shrink-0 font-mono text-[10px] text-suave">{p.rqCodigo.slice(-4)}</span>}
            </Link>
          </li>
        ))}
        {paginas.length === 0 && vacio && <li className="px-2 py-1 text-xs text-suave">{vacio}</li>}
      </ul>
    </div>
  )
}
