import type { EstadoFase } from '../api/tipos'

export const ETIQUETA_FASE: Record<EstadoFase, string> = {
  PENDIENTE: 'Sin asignar',
  ASIGNADO: 'Por hacer',
  EN_DESARROLLO: 'En desarrollo',
  FINALIZADO: 'Finalizada',
}

/** Mismos colores que los estados del RQ (Asignado violeta, En desarrollo verde azulado, terminado verde). */
export const COLOR_FASE: Record<EstadoFase, string> = {
  PENDIENTE: '#D97706',
  ASIGNADO: '#8B5CF6',
  EN_DESARROLLO: '#0D9488',
  FINALIZADO: '#16A34A',
}

/** Siguiente paso natural de una fase para quien la trabaja (null = no hay botón). */
export function siguienteFase(estado: EstadoFase): { destino: EstadoFase; texto: string } | null {
  if (estado === 'ASIGNADO') return { destino: 'EN_DESARROLLO', texto: 'Empezar' }
  if (estado === 'EN_DESARROLLO') return { destino: 'FINALIZADO', texto: 'Finalizar' }
  return null
}

/** «1 h 20 min», «45 min». */
export function duracion(minutos: number): string {
  if (minutos < 60) return `${minutos} min`
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
