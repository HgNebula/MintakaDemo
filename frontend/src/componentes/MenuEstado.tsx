import { useEffect, useRef, useState } from 'react'
import type { Estado, RqResumen } from '../api/tipos'
import { EstadoBadge } from './EstadoBadge'

interface Props {
  rq: Pick<RqResumen, 'id' | 'codigo' | 'estado'>
  destinos: Estado[]
  onElegir: (destino: Estado) => void
}

/** Muestra el estado actual y, si el usuario puede moverlo, un menú con SOLO los destinos válidos. */
export function MenuEstado({ rq, destinos, onElegir }: Props) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierto])

  if (destinos.length === 0) {
    return <EstadoBadge estado={rq.estado} />
  }

  return (
    <div ref={ref} className="relative inline-block" onClick={(e) => e.stopPropagation()}>
      <button
        className="rounded-full ring-1 ring-transparent transition hover:ring-borde"
        onClick={() => setAbierto((a) => !a)}
        aria-haspopup="menu"
        aria-expanded={abierto}
      >
        <EstadoBadge estado={rq.estado} />
      </button>
      {abierto && (
        <div role="menu" className="tarjeta absolute left-0 top-full z-30 mt-1 min-w-40 p-1 shadow-panel">
          <p className="px-2 py-1 text-[11px] uppercase tracking-wide text-suave">Mover a</p>
          {destinos.map((d) => (
            <button
              key={d.id}
              role="menuitem"
              className="flex w-full items-center rounded-md px-2 py-1.5 text-left hover:bg-elevado"
              onClick={() => {
                setAbierto(false)
                onElegir(d)
              }}
            >
              <EstadoBadge estado={d} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
