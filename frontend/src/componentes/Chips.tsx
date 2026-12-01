import type { IdNombre } from '../api/tipos'
import { IcHerramienta } from '../ui/Iconos'
import { colorDe } from '../ui/formato'

/** Cliente con "logo" de iniciales en un color estable (mismo cliente = mismo color). */
export function ClienteChip({ cliente, compacto }: { cliente: IdNombre | null; compacto?: boolean }) {
  if (!cliente) return <span className="text-suave">—</span>
  const c = colorDe(cliente.nombre)
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full font-medium ${compacto ? 'py-0.5 pl-0.5 pr-2 text-[11px]' : 'py-0.5 pl-1 pr-2.5 text-xs'}`}
      style={{ backgroundColor: c.fondo, color: c.texto }}
      title={cliente.nombre}
    >
      <span
        className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
        style={{ backgroundColor: c.base }}
      >
        {cliente.nombre.trim().slice(0, 2).toUpperCase()}
      </span>
      <span className="truncate">{cliente.nombre}</span>
    </span>
  )
}

export function HerramientaChip({ herramienta, compacto }: { herramienta: IdNombre; compacto?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-elevado font-medium text-texto ${compacto ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs'}`}
    >
      <IcHerramienta nombre={herramienta.nombre} width={12} height={12} className="text-primario" />
      {herramienta.nombre}
    </span>
  )
}

export function HerramientasChips({ herramientas, compacto }: { herramientas: IdNombre[]; compacto?: boolean }) {
  if (herramientas.length === 0) return <span className="text-suave">—</span>
  return (
    <span className="inline-flex flex-wrap gap-1">
      {herramientas.map((h) => (
        <HerramientaChip key={h.id} herramienta={h} compacto={compacto} />
      ))}
    </span>
  )
}
