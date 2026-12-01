/**
 * Ruta base de la aplicación: '' si vive en la raíz del sitio, '/App/MintakaRQ' si vive en una subcarpeta.
 * Se fija al compilar con VITE_BASE (ver vite.config.ts). Los datos guardados (portadas, fondos, imágenes de documentos)
 * conservan la ruta sin base ("/api/imagenes/…"): solo al mostrarlos se les antepone.
 */
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

/**
 * Modo "hosting PHP simple" (VITE_MODO_PHP=1 al compilar): el servidor no reescribe URLs (nginx en Azure App Service para Linux
 * manda todo lo que no sea un archivo real al index.php de la raíz). Entonces la API se llama por un archivo real,
 * `api/index.php?_r=/api/rqs/3&…`, y la aplicación navega con `#` para que recargar una pantalla no dependa del servidor.
 */
export const MODO_PHP = import.meta.env.VITE_MODO_PHP === '1'

const esApi = (ruta: string) => ruta.startsWith('/api/') || ruta.startsWith('/api?')

/** Archivo estático de la aplicación (p. ej. /logo.svg). */
export const urlApp = (ruta: string) => BASE + ruta

/** Ruta de la API o de una imagen servida por la API. Cualquier otra URL se deja tal cual. */
export function urlApi(ruta: string): string {
  if (!esApi(ruta)) return ruta
  if (!MODO_PHP) return BASE + ruta
  const i = ruta.indexOf('?')
  const camino = i < 0 ? ruta : ruta.slice(0, i)
  const consulta = i < 0 ? '' : ruta.slice(i + 1)
  return `${BASE}/api/index.php?_r=${encodeURIComponent(camino)}${consulta ? '&' + consulta : ''}`
}

/** Inverso de urlApi: devuelve la ruta portable ("/api/imagenes/uuid") para guardar siempre lo mismo. */
export function sinBase(ruta: string | null): string | null {
  if (!ruta) return ruta
  const m = ruta.match(/[?&]_r=([^&]+)/)
  if (m && ruta.includes('/api/index.php')) return decodeURIComponent(m[1])
  return BASE && ruta.startsWith(BASE + '/api/') ? ruta.slice(BASE.length) : ruta
}

/** URL a la que Microsoft devuelve al usuario tras iniciar sesión (debe estar registrada en Entra ID). */
export const urlRedireccionMicrosoft = () => (MODO_PHP ? `${window.location.origin}${BASE}/redirect.html` : window.location.origin)
