import { useState, type CSSProperties } from 'react'
import { useFotos } from '../api/hooksFotos'
import { colorDe, iniciales } from '../ui/formato'
import { urlApi } from '../ui/rutas'

/**
 * La cara de una persona: su foto si la subió (una sola vez para toda la aplicación) o, si no, sus iniciales sobre un color.
 * Se usa en todas partes donde aparece alguien: tabla, Kanban, indicadores, quién está conectado, comentarios…
 */
export function FotoUsuario({
  usuarioId,
  nombre,
  tam = 24,
  className = '',
  style,
  titulo,
}: {
  usuarioId?: number
  nombre: string
  tam?: number
  className?: string
  style?: CSSProperties
  /** Texto al pasar el ratón (por defecto, el nombre). */
  titulo?: string
}) {
  const { data } = useFotos()
  const [fallo, setFallo] = useState(false)
  const url = usuarioId !== undefined ? data?.[String(usuarioId)] : undefined
  const caja = { width: tam, height: tam, ...style }
  if (url && !fallo) {
    return (
      <img
        src={urlApi(url)}
        alt={nombre}
        title={titulo ?? nombre}
        loading="lazy"
        onError={() => setFallo(true)}
        className={`shrink-0 rounded-full object-cover ${className}`}
        style={caja}
      />
    )
  }
  return (
    <span
      title={titulo ?? nombre}
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${className}`}
      style={{ ...caja, backgroundColor: colorDe(nombre).base, fontSize: Math.round(tam * 0.4) }}
    >
      {iniciales(nombre)}
    </span>
  )
}
