import type { Estado, Flujo } from '../api/tipos'

export function fechaCorta(iso: string | null): string {
  if (!iso) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' })
}

export function tamanoLegible(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/)
  return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? '') : '')).toUpperCase()
}

/** Paleta de acentos cálidos/neutros que combina con el tema ladrillo; el color sale de un hash del texto. */
const BASES = ['#B91C1C', '#C2410C', '#A16207', '#15803D', '#0F766E', '#1D4ED8', '#6D28D9', '#BE185D']
/** El texto mezcla el color con el color de texto del tema: se oscurece en tema claro y se aclara en oscuro (siempre legible). */
const PALETA = BASES.map((base) => ({ base, fondo: `${base}26`, texto: `color-mix(in srgb, ${base} 62%, var(--c-texto))` }))

export function colorDe(texto: string) {
  let h = 0
  for (const ch of texto) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETA[h % PALETA.length]!
}

/** Estados a los que el usuario puede mover un RQ desde `origenId` según la matriz del backend. */
export function destinosPermitidos(flujo: Flujo | undefined, origenId: number, roles: string[]): Estado[] {
  if (!flujo) return []
  const ids = new Set(
    flujo.transiciones
      .filter((t) => t.origenId === origenId && t.roles.some((r) => roles.includes(r)))
      .map((t) => t.destinoId),
  )
  return flujo.estados.filter((e) => ids.has(e.id))
}

export const NOMBRE_CAMPO: Record<string, string> = {
  titulo: 'Título',
  cliente: 'Cliente',
  herramientas: 'Herramientas',
  fechaInicio: 'Fecha de inicio',
  fechaFin: 'Fecha fin',
  responsables: 'Responsables',
  estado: 'Estado',
}
