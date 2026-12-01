/** Utilidades de fecha en hora LOCAL (evita el desfase de un día que causa `new Date('2026-10-05')` en UTC). */

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

export function aFecha(iso: string): Date {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(a!, m! - 1, d!)
}

export function aISO(f: Date): string {
  const m = String(f.getMonth() + 1).padStart(2, '0')
  const d = String(f.getDate()).padStart(2, '0')
  return `${f.getFullYear()}-${m}-${d}`
}

export function sumarDias(f: Date, dias: number): Date {
  return new Date(f.getFullYear(), f.getMonth(), f.getDate() + dias)
}

export function diasEntre(a: Date, b: Date): number {
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000)
}

export function hoy(): Date {
  const n = new Date()
  return new Date(n.getFullYear(), n.getMonth(), n.getDate())
}

/** Lunes de la semana de `f`. */
export function inicioSemana(f: Date): Date {
  const d = (f.getDay() + 6) % 7
  return sumarDias(f, -d)
}

export function mismoDia(a: Date, b: Date): boolean {
  return diasEntre(a, b) === 0
}

/** Período que ocupa un RQ en pantalla: sin fin = en curso, llega hasta hoy (nunca antes de su inicio). */
export function periodo(rq: { fechaInicio: string | null; fechaFin: string | null }): { inicio: Date; fin: Date } | null {
  if (!rq.fechaInicio) return null
  const inicio = aFecha(rq.fechaInicio)
  if (rq.fechaFin) return { inicio, fin: aFecha(rq.fechaFin) }
  const h = hoy()
  return { inicio, fin: h < inicio ? inicio : h }
}
