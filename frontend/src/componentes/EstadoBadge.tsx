import type { Estado } from '../api/tipos'

export function EstadoBadge({ estado }: { estado: Pick<Estado, 'nombre' | 'color'> }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={{ color: `color-mix(in srgb, ${estado.color} 68%, var(--c-texto))`, backgroundColor: `${estado.color}26` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: estado.color }} />
      {estado.nombre}
    </span>
  )
}
