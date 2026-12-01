import type { KpiCarga } from '../api/tipos'

export interface EstadoCarga {
  texto: string
  /** Color del anillo y del punto (variable CSS del tema). */
  color: string
  detalle: string
}

/**
 * Cómo está una persona respecto al límite de RQs activos (Asignado + En desarrollo). Sirve para decidir a quién asignar:
 * verde = tiene capacidad, ámbar = justo en el límite, rojo = pasada del límite (cuello de botella).
 */
export function estadoCarga(c: Pick<KpiCarga, 'activos'>, limite: number): EstadoCarga {
  const a = c.activos
  if (a === 0) return { texto: 'Libre', color: 'var(--color-ok)', detalle: `Sin RQs activos: puede tomar hasta ${limite}` }
  if (a < limite) return { texto: 'Disponible', color: 'var(--color-ok)', detalle: `Puede tomar ${limite - a} más` }
  if (a === limite) return { texto: 'Al límite', color: 'var(--color-aviso)', detalle: 'Ya tiene el máximo cómodo' }
  return { texto: 'Saturado', color: 'var(--color-error)', detalle: `${a - limite} por encima del límite` }
}

/** Texto y color del plazo de un RQ según su fecha de fin (YYYY-MM-DD) y el día de hoy. */
export function plazo(fechaFin: string | null): { texto: string; color: string } | null {
  if (!fechaFin) return null
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const [a, m, d] = fechaFin.split('-').map(Number)
  const dias = Math.round((new Date(a!, m! - 1, d!).getTime() - hoy.getTime()) / 86_400_000)
  if (dias < 0) return { texto: `Vencido hace ${-dias} d`, color: 'var(--color-error)' }
  if (dias === 0) return { texto: 'Vence hoy', color: 'var(--color-aviso)' }
  if (dias === 1) return { texto: 'Vence mañana', color: 'var(--color-aviso)' }
  return { texto: `Vence en ${dias} d`, color: 'var(--color-suave)' }
}
