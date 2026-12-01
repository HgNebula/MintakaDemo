import { useState, type ReactNode } from 'react'

interface Opcion {
  id: number
  nombre: string
}

type Props =
  | { tipo: 'texto'; valor: string; onGuardar: (v: string) => void; deshabilitado?: boolean; mostrar?: ReactNode }
  | { tipo: 'fecha'; valor: string | null; onGuardar: (v: string | null) => void; deshabilitado?: boolean; mostrar?: ReactNode }
  | {
      tipo: 'select'
      valor: number | null
      opciones: Opcion[]
      onGuardar: (v: number | null) => void
      deshabilitado?: boolean
      mostrar?: ReactNode
    }

/** Celda de la grilla con edición en línea: clic para editar, Enter/blur guarda, Esc cancela. */
export function CeldaEditable(props: Props) {
  const [editando, setEditando] = useState(false)

  const mostrar =
    props.mostrar ??
    (props.tipo === 'select'
      ? (props.opciones.find((o) => o.id === props.valor)?.nombre ?? '—')
      : props.valor || '—')

  if (props.deshabilitado || !editando) {
    return (
      <div
        className={`min-h-6 truncate rounded px-1 py-0.5 ${props.deshabilitado ? '' : 'cursor-text hover:bg-elevado'}`}
        onClick={(e) => {
          if (props.deshabilitado) return
          e.stopPropagation()
          setEditando(true)
        }}
        title={props.deshabilitado ? undefined : 'Clic para editar'}
      >
        {mostrar}
      </div>
    )
  }

  const cerrar = () => setEditando(false)

  if (props.tipo === 'texto') {
    return (
      <input
        className="input py-0.5"
        autoFocus
        defaultValue={props.valor}
        maxLength={255}
        onClick={(e) => e.stopPropagation()}
        onBlur={(e) => {
          const v = e.target.value.trim()
          if (v && v !== props.valor) props.onGuardar(v)
          cerrar()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') cerrar()
        }}
      />
    )
  }

  if (props.tipo === 'fecha') {
    return (
      <input
        type="date"
        className="input py-0.5"
        autoFocus
        defaultValue={props.valor ?? ''}
        onClick={(e) => e.stopPropagation()}
        onBlur={(e) => {
          const v = e.target.value || null
          if (v !== props.valor) props.onGuardar(v)
          cerrar()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') cerrar()
        }}
      />
    )
  }

  return (
    <select
      className="input py-0.5"
      autoFocus
      defaultValue={props.valor ?? ''}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        const v = e.target.value ? Number(e.target.value) : null
        if (v !== props.valor) props.onGuardar(v)
        cerrar()
      }}
      onBlur={cerrar}
      onKeyDown={(e) => e.key === 'Escape' && cerrar()}
    >
      <option value="">— Sin asignar —</option>
      {props.opciones.map((o) => (
        <option key={o.id} value={o.id}>
          {o.nombre}
        </option>
      ))}
    </select>
  )
}
