/**
 * Reduce una captura o foto antes de subirla (lado mayor 1600 px, JPEG 85 %): sigue siendo legible (p. ej. un correo) y pesa
 * unos 100-400 KB, así que nunca roza el límite del servidor aunque la imagen original sea enorme.
 */
export async function reducirImagen(archivo: File, maximo = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
  const escala = Math.min(1, maximo / Math.max(bmp.width, bmp.height))
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.max(1, Math.round(bmp.width * escala))
  lienzo.height = Math.max(1, Math.round(bmp.height * escala))
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('El navegador no puede procesar la imagen')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, lienzo.width, lienzo.height)
  ctx.drawImage(bmp, 0, 0, lienzo.width, lienzo.height)
  bmp.close()
  return await new Promise<Blob>((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo reducir la imagen'))), 'image/jpeg', 0.85))
}
