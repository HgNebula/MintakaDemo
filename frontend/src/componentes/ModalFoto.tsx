import { useRef, useState } from 'react'
import { useCambiarFoto, useFotos } from '../api/hooksFotos'
import { useAuth } from '../auth/AuthContext'
import { Modal } from '../ui/Modal'
import { urlApi } from '../ui/rutas'
import { mensajeDeError, toast } from '../ui/toast'
import { FotoUsuario } from './FotoUsuario'

const LADO = 256

/** Recorta al centro en cuadrado y reduce a 256×256 (JPEG): pesa unos 20-40 KB, así no importa el tamaño de la foto original. */
async function reducir(archivo: File): Promise<Blob> {
  const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
  const lado = Math.min(bmp.width, bmp.height)
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = LADO
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('El navegador no puede procesar la imagen')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, LADO, LADO)
  ctx.drawImage(bmp, (bmp.width - lado) / 2, (bmp.height - lado) / 2, lado, lado, 0, 0, LADO, LADO)
  bmp.close()
  return await new Promise<Blob>((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo reducir la imagen'))), 'image/jpeg', 0.88))
}

/** Cambiar MI foto de perfil: cada persona la suya; se ve en todas las pantallas. */
export function ModalFoto({ onCerrar }: { onCerrar: () => void }) {
  const { usuario } = useAuth()
  const { data: fotos } = useFotos()
  const { subir, quitar } = useCambiarFoto()
  const entrada = useRef<HTMLInputElement>(null)
  const [nueva, setNueva] = useState<Blob | null>(null)
  const [vista, setVista] = useState<string | null>(null)
  const [leyendo, setLeyendo] = useState(false)
  if (!usuario) return null
  const actual = fotos?.[String(usuario.id)]

  async function elegir(f: File | undefined) {
    if (!f) return
    if (!f.type.startsWith('image/')) {
      toast.error('Elige una imagen (JPG, PNG, WebP…)')
      return
    }
    setLeyendo(true)
    try {
      const blob = await reducir(f)
      if (vista) URL.revokeObjectURL(vista)
      setNueva(blob)
      setVista(URL.createObjectURL(blob))
    } catch (e) {
      toast.error(mensajeDeError(e))
    } finally {
      setLeyendo(false)
    }
  }

  async function guardar() {
    if (!nueva) return
    try {
      await subir.mutateAsync(nueva)
      toast.ok('Foto actualizada')
      onCerrar()
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  async function borrar() {
    try {
      await quitar.mutateAsync()
      toast.ok('Foto quitada')
      onCerrar()
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  const ocupado = subir.isPending || quitar.isPending || leyendo
  return (
    <Modal titulo="Mi foto de perfil" onCerrar={onCerrar}>
      <div className="flex flex-col items-center gap-4">
        {vista ? (
          <img src={vista} alt="Vista previa" className="h-32 w-32 rounded-full object-cover" />
        ) : actual ? (
          <img src={urlApi(actual)} alt="Tu foto actual" className="h-32 w-32 rounded-full object-cover" />
        ) : (
          <FotoUsuario nombre={usuario.nombre} tam={128} />
        )}
        <p className="text-center text-xs text-suave">
          Se recorta en cuadrado y se ve en toda la plataforma: tablas, Kanban, indicadores y quién está conectado. Solo tú cambias la tuya.
        </p>
        <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => { void elegir(e.target.files?.[0]); e.target.value = '' }} />
        <button type="button" className="btn" disabled={ocupado} onClick={() => entrada.current?.click()}>
          {leyendo ? 'Preparando…' : nueva ? 'Elegir otra' : 'Elegir una imagen'}
        </button>
      </div>
      <div className="mt-5 flex items-center justify-between">
        {actual && !nueva ? (
          <button type="button" className="btn btn-peligro" disabled={ocupado} onClick={() => void borrar()}>Quitar foto</button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="btn btn-primario" disabled={!nueva || ocupado} onClick={() => void guardar()}>Guardar</button>
        </div>
      </div>
    </Modal>
  )
}
