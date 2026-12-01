import type { CSSProperties } from 'react'
import { urlApi } from './rutas'

/** Degradados predefinidos (clave → CSS). La clave es lo que se guarda en el servidor. */
export const DEGRADADOS: { clave: string; nombre: string; css: string }[] = [
  { clave: 'ladrillo', nombre: 'Ladrillo', css: 'linear-gradient(135deg,#7f1d1d,#d91b24 60%,#f59e0b)' },
  { clave: 'grafito', nombre: 'Grafito', css: 'linear-gradient(135deg,#0f172a,#334155)' },
  { clave: 'oceano', nombre: 'Océano', css: 'linear-gradient(135deg,#0c4a6e,#0ea5e9)' },
  { clave: 'bosque', nombre: 'Bosque', css: 'linear-gradient(135deg,#14532d,#22c55e)' },
  { clave: 'atardecer', nombre: 'Atardecer', css: 'linear-gradient(135deg,#7c2d12,#f97316,#fbbf24)' },
  { clave: 'lavanda', nombre: 'Lavanda', css: 'linear-gradient(135deg,#4c1d95,#a78bfa)' },
]

export const COLORES_FONDO = ['#D91B24', '#B45309', '#15803D', '#0F766E', '#1D4ED8', '#6D28D9', '#BE185D', '#334155']

/** Colores para la portada de una tarjeta. */
export const COLORES_PORTADA = ['#D91B24', '#F97316', '#EAB308', '#22C55E', '#14B8A6', '#3B82F6', '#8B5CF6', '#EC4899']

/** Convierte el valor guardado ("color:#hex" | "grad:clave" | "img:/api/imagenes/uuid") en estilo CSS. */
export function estiloFondo(fondo: string | null | undefined): CSSProperties | undefined {
  if (!fondo) return undefined
  if (fondo.startsWith('color:')) return { background: fondo.slice(6) }
  if (fondo.startsWith('grad:')) {
    const d = DEGRADADOS.find((x) => x.clave === fondo.slice(5))
    return d ? { background: d.css } : undefined
  }
  if (fondo.startsWith('img:')) return { backgroundImage: `url(${urlApi(fondo.slice(4))})`, backgroundSize: 'cover', backgroundPosition: 'center' }
  return undefined
}
