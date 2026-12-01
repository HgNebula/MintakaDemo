import type { ComponentType } from 'react'
import type { IconBaseProps } from 'react-icons'
import {
  MdAdd,
  MdArrowBack,
  MdArrowDownward,
  MdArrowForward,
  MdArrowUpward,
  MdAttachFile,
  MdChecklist,
  MdChevronLeft,
  MdChevronRight,
  MdClose,
  MdCode,
  MdDataObject,
  MdDeleteOutline,
  MdFormatListBulleted,
  MdFormatListNumbered,
  MdFormatQuote,
  MdHorizontalRule,
  MdOpenInNew,
  MdOutlineAccessTime,
  MdOutlineCalendarMonth,
  MdOutlineChatBubbleOutline,
  MdOutlineCheckBox,
  MdOutlineCheckCircle,
  MdOutlineDarkMode,
  MdOutlineDescription,
  MdOutlineFilterAlt,
  MdOutlineGroups,
  MdOutlineImage,
  MdOutlineLanguage,
  MdOutlineLightMode,
  MdOutlineLock,
  MdOutlineNotifications,
  MdOutlinePalette,
  MdOutlineSmartphone,
  MdOutlineStickyNote2,
  MdOutlineTableChart,
  MdTextFields,
  MdTipsAndUpdates,
  MdWarningAmber,
} from 'react-icons/md'

/** Props compatibles con el estilo anterior: width/height se traducen al tamaño del icono. */
type P = IconBaseProps & { width?: number | string; height?: number | string }

const crear =
  (Icono: ComponentType<IconBaseProps>) =>
  ({ width, height, size, ...resto }: P) => <Icono aria-hidden size={size ?? width ?? height ?? 16} {...resto} />

// Archivos y mensajes
export const IcClip = crear(MdAttachFile)
export const IcComentario = crear(MdOutlineChatBubbleOutline)
export const IcChecklist = crear(MdOutlineCheckBox)
export const IcDocumento = crear(MdOutlineDescription)
export const IcNota = crear(MdOutlineStickyNote2)
export const IcImagen = crear(MdOutlineImage)
export const IcCampana = crear(MdOutlineNotifications)

// Herramientas / plataformas
export const IcWeb = crear(MdOutlineLanguage)
export const IcApp = crear(MdOutlineSmartphone)

// Interfaz
export const IcMas = crear(MdAdd)
export const IcCerrar = crear(MdClose)
export const IcSol = crear(MdOutlineLightMode)
export const IcLuna = crear(MdOutlineDarkMode)
export const IcFiltro = crear(MdOutlineFilterAlt)
export const IcReloj = crear(MdOutlineAccessTime)
export const IcCalendario = crear(MdOutlineCalendarMonth)
export const IcPaleta = crear(MdOutlinePalette)
export const IcCandado = crear(MdOutlineLock)
export const IcGrupo = crear(MdOutlineGroups)
export const IcEliminar = crear(MdDeleteOutline)
export const IcOk = crear(MdOutlineCheckCircle)
export const IcAdvertencia = crear(MdWarningAmber)
export const IcAbrirExterno = crear(MdOpenInNew)
export const IcFlechaAtras = crear(MdArrowBack)
export const IcFlechaAdelante = crear(MdArrowForward)
export const IcOrdenAsc = crear(MdArrowUpward)
export const IcOrdenDesc = crear(MdArrowDownward)

// Editor
export const IcLista = crear(MdFormatListBulleted)
export const IcListaNumerada = crear(MdFormatListNumbered)
export const IcTareas = crear(MdChecklist)
export const IcCita = crear(MdFormatQuote)
export const IcLlamada = crear(MdTipsAndUpdates)
export const IcCodigo = crear(MdCode)
export const IcLlaves = crear(MdDataObject)
export const IcTabla = crear(MdOutlineTableChart)
export const IcSeparador = crear(MdHorizontalRule)
export const IcTexto = crear(MdTextFields)

export const IcFlecha = ({ dir, ...p }: P & { dir: 'izq' | 'der' }) => {
  const Icono = dir === 'izq' ? MdChevronLeft : MdChevronRight
  return <Icono aria-hidden size={p.size ?? p.width ?? p.height ?? 16} className={p.className} />
}

/** Icono según el nombre de la herramienta: "…App" → móvil, el resto → web. */
export function IcHerramienta({ nombre, ...p }: P & { nombre: string }) {
  return /app|m[oó]vil|mobile/i.test(nombre) ? <IcApp {...p} /> : <IcWeb {...p} />
}
