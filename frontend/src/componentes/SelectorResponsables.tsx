import { useState } from 'react'
import { useUsuarios } from '../api/hooks'
import { FotoUsuario } from './FotoUsuario'
import { IcCerrar } from '../ui/Iconos'

interface Props {
  seleccion: number[]
  onCambiar: (ids: number[]) => void
  deshabilitado?: boolean
}

/** Multi-selección de responsables (un RQ puede tener varios: analista, desarrollador, QA…). */
export function SelectorResponsables({ seleccion, onCambiar, deshabilitado }: Props) {
  const { data: usuarios = [] } = useUsuarios()
  const [busqueda, setBusqueda] = useState('')
  const [abierto, setAbierto] = useState(false)

  const elegidos = usuarios.filter((u) => seleccion.includes(u.id))
  const disponibles = usuarios.filter(
    (u) => !seleccion.includes(u.id) && (u.nombre + u.correo).toLowerCase().includes(busqueda.toLowerCase()),
  )

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {elegidos.map((u) => (
          <span key={u.id} className="inline-flex items-center gap-1.5 rounded-full bg-primario/15 py-0.5 pl-1 pr-2 text-xs text-primario-suave">
            <FotoUsuario usuarioId={u.id} nombre={u.nombre} tam={20} />
            {u.nombre}
            {!deshabilitado && (
              <button
                type="button"
                aria-label={`Quitar a ${u.nombre}`}
                className="text-suave hover:text-error"
                onClick={() => onCambiar(seleccion.filter((id) => id !== u.id))}
              >
                <IcCerrar size={12} />
              </button>
            )}
          </span>
        ))}
        {elegidos.length === 0 && <span className="text-xs text-suave">Sin responsables</span>}
        {!deshabilitado && (
          <button type="button" className="rounded-full border border-dashed border-borde px-2 py-0.5 text-xs text-suave hover:text-texto" onClick={() => setAbierto((a) => !a)}>
            + Agregar
          </button>
        )}
      </div>
      {abierto && !deshabilitado && (
        <div className="tarjeta mt-2 p-2">
          <input className="input mb-2" autoFocus placeholder="Buscar por nombre o correo…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          <ul className="max-h-44 overflow-y-auto">
            {disponibles.map((u) => (
              <li key={u.id}>
                <button
                type="button"
                  className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left hover:bg-elevado"
                  onClick={() => {
                    onCambiar([...seleccion, u.id])
                    setBusqueda('')
                  }}
                >
                  <span>{u.nombre}</span>
                  <span className="text-xs text-suave">{u.roles.join(', ')}</span>
                </button>
              </li>
            ))}
            {disponibles.length === 0 && <li className="px-2 py-2 text-xs text-suave">Sin resultados</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
