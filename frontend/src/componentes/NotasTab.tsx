import { useEffect, useRef, useState } from 'react'
import { usePaginaAcciones, usePaginas } from '../api/hooksExtra'
import { PLANTILLAS } from '../editor/plantillas'
import { IcFlechaAtras } from '../ui/Iconos'
import { IconoPagina } from '../ui/IconosPagina'
import { fechaHora } from '../ui/formato'
import { mensajeDeError, toast } from '../ui/toast'
import { PaginaEditor } from './PaginaEditor'

/** Notas del RQ: una página por cada conversación, decisión o documento (estilo Notion). */
export function NotasTab({ rqId }: { rqId: number }) {
  const { data: notas = [], isLoading } = usePaginas({ ambito: 'RQ', rqId })
  const { crear } = usePaginaAcciones()
  const [abierta, setAbierta] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [menu])

  async function nueva(id: (typeof PLANTILLAS)[number]['id']) {
    setMenu(false)
    const pl = PLANTILLAS.find((p) => p.id === id)!
    try {
      const r = await crear.mutateAsync({ titulo: pl.titulo(), icono: pl.icono, ambito: 'RQ', rqId, contenido: pl.contenido() })
      setAbierta(r.pagina.id)
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  if (abierta !== null) {
    return (
      <div>
        <button className="mb-3 text-sm text-primario hover:underline" onClick={() => setAbierta(null)}>
          <span className="inline-flex items-center gap-1"><IcFlechaAtras size={14} /> Todas las notas</span>
        </button>
        <PaginaEditor id={abierta} compacto onEliminada={() => setAbierta(null)} />
      </div>
    )
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-suave">
          Anota aquí cada conversación con el analista, decisiones y documentación del RQ. Se conserva aunque cambie el estado del RQ.
        </p>
        <div ref={ref} className="relative shrink-0">
          <button className="btn btn-primario" onClick={() => setMenu((m) => !m)} disabled={crear.isPending}>
            + Nueva nota
          </button>
          {menu && (
            <div className="tarjeta absolute right-0 top-full z-20 mt-1 w-72 p-1 shadow-panel">
              {PLANTILLAS.map((p) => (
                <button key={p.id} className="flex w-full items-start gap-3 rounded-md px-2.5 py-2 text-left hover:bg-elevado" onClick={() => void nueva(p.id)}>
                  <IconoPagina icono={p.icono} size={24} />
                  <span>
                    <span className="block text-[13px] font-medium">{p.nombre}</span>
                    <span className="block text-xs text-suave">{p.descripcion}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {isLoading && <p className="text-suave">Cargando…</p>}
      <ul className="space-y-2">
        {notas.map((n) => (
          <li key={n.id}>
            <button
              className="flex w-full items-start gap-3 rounded-xl border border-borde bg-tarjeta p-3 text-left transition-colors hover:border-primario/50"
              onClick={() => setAbierta(n.id)}
            >
              <IconoPagina icono={n.icono} size={26} className={n.icono ? '' : 'text-suave'} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-[15px] font-bold">{n.titulo}</span>
                {n.extracto && <span className="mt-0.5 line-clamp-2 block text-xs text-suave">{n.extracto}</span>}
                <span className="mt-1 block text-[11px] text-suave">
                  {n.autor} · {fechaHora(n.actualizadoEn)}
                </span>
              </span>
            </button>
          </li>
        ))}
        {!isLoading && notas.length === 0 && (
          <li className="rounded-xl border border-dashed border-borde py-10 text-center text-sm text-suave">
            Este RQ aún no tiene notas. Crea la primera con «Nueva nota».
          </li>
        )}
      </ul>
    </div>
  )
}
