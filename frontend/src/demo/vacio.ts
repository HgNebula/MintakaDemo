// Módulo vacío para la DEMO: reemplaza (con alias de Vite) las versiones de PHP que no se usan, el archivo icu.dat (30 MB,
// solo para la extensión intl) y la detección de JSPI. Así el build lleva un solo PHP: 8.3 en su variante «asyncify».
export async function getPHPLoaderModule(): Promise<never> {
  throw new Error('Versión de PHP no incluida en la demo')
}
export async function getIntlExtensionPath(): Promise<never> {
  throw new Error('La extensión intl no está incluida en la demo')
}
/** Sin JSPI: se usa siempre la variante asyncify, que funciona en todos los navegadores. */
export async function jspi() {
  return false
}
export default ''
