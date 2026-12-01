import { useEffect, useRef, useState } from 'react'
import { useHerramientas } from '../api/hooks'
import type { IdNombre } from '../api/tipos'
import { HerramientasChips } from './Chips'
import { IcHerramienta } from '../ui/Iconos'

interface Props {
  seleccion: number[]
  onCambiar: (ids: number[]) => void
  deshabilitado?: boolean
  /** "chips": muestra las elegidas y abre un menú; "casillas": lista siempre visible (formularios). */
  modo?: 'chips' | 'casillas'
}

/** Un RQ puede afectar a varias herramientas/repositorios (App Web, App Móvil o ambas). */
export function SelectorHerramientas({ seleccion, onCambiar, deshabilitado, modo = 'chips' }: Props) {
  const { data: todas = [] } = useHerramientas()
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

  const alternar = (id: number) => onCambiar(seleccion.includes(id) ? seleccion.filter((x) => x !== id) : [...seleccion, id])
  const elegidas: IdNombre[] = todas.filter((h) => seleccion.includes(h.id))

  const lista = (
    <ul className="space-y-0.5">
      {todas.map((h) => (
        <li key={h.id}>
          <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-elevado">
            <input type="checkbox" className="accent-primario" checked={seleccion.includes(h.id)} onChange={() => alternar(h.id)} />
            <IcHerramienta nombre={h.nombre} className="text-primario" />
            <span>{h.nombre}</span>
          </label>
        </li>
      ))}
      {todas.length === 0 && <li className="px-2 py-1.5 text-xs text-suave">No hay herramientas. Agrégalas en Administración.</li>}
    </ul>
  )

  if (modo === 'casillas') {
    return <div className="rounded-lg border border-borde bg-tarjeta p-1">{lista}</div>
  }

  if (deshabilitado) return <HerramientasChips herramientas={elegidas} />

  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="min-h-6 w-full rounded px-1 py-0.5 text-left hover:bg-elevado"
        onClick={() => setAbierto((a) => !a)}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        title="Clic para elegir herramientas"
      >
        <HerramientasChips herramientas={elegidas} />
      </button>
      {abierto && <div className="tarjeta absolute left-0 top-full z-30 mt-1 min-w-48 p-1 shadow-panel">{lista}</div>}
    </div>
  )
}
