import Image from '@tiptap/extension-image'
import { sinBase, urlApi } from '../ui/rutas'

/**
 * Imagen del editor que GUARDA la ruta portable ("/api/imagenes/uuid") y le antepone la base de la aplicación solo al
 * dibujarla: así el documento funciona igual si el sitio vive en la raíz o en una subcarpeta (/App/MintakaRQ).
 */
export const ImagenBase = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      src: {
        default: null,
        parseHTML: (el: HTMLElement) => sinBase(el.getAttribute('src')),
        renderHTML: (attrs: { src?: string | null }) => (attrs.src ? { src: urlApi(attrs.src) } : {}),
      },
    }
  },
})
