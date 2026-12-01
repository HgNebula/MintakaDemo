import { useState, type ComponentType } from 'react'
import type { IconBaseProps } from 'react-icons'
import {
  MdAttachFile,
  MdChecklist,
  MdHistory,
  MdOutlineAnalytics,
  MdOutlineApi,
  MdOutlineAppShortcut,
  MdOutlineAssignment,
  MdOutlineBadge,
  MdOutlineBarChart,
  MdOutlineBolt,
  MdOutlineBookmarkBorder,
  MdOutlineBugReport,
  MdOutlineBuild,
  MdOutlineCalendarMonth,
  MdOutlineChat,
  MdOutlineCheckCircle,
  MdOutlineCloud,
  MdOutlineCode,
  MdOutlineDashboard,
  MdOutlineDescription,
  MdOutlineDesignServices,
  MdOutlineEditNote,
  MdOutlineEventNote,
  MdOutlineExtension,
  MdOutlineFlag,
  MdOutlineFolder,
  MdOutlineGroups,
  MdOutlineHandshake,
  MdOutlineHelpOutline,
  MdOutlineInventory2,
  MdOutlineLanguage,
  MdOutlineLightbulb,
  MdOutlineLocalFireDepartment,
  MdOutlineLocalShipping,
  MdOutlineLock,
  MdOutlineMail,
  MdOutlineMap,
  MdOutlineMemory,
  MdOutlineMenuBook,
  MdOutlinePayments,
  MdOutlinePerson,
  MdOutlinePhone,
  MdOutlinePhoneAndroid,
  MdOutlinePushPin,
  MdOutlineReceiptLong,
  MdOutlineRocketLaunch,
  MdOutlineRule,
  MdOutlineSchedule,
  MdOutlineSchool,
  MdOutlineScience,
  MdOutlineSecurity,
  MdOutlineSettings,
  MdOutlineShoppingCart,
  MdOutlineStarOutline,
  MdOutlineStorage,
  MdOutlineStore,
  MdOutlineSyncAlt,
  MdOutlineTerminal,
  MdOutlineTranslate,
  MdOutlineVpnKey,
  MdTune,
} from 'react-icons/md'

type Icono = ComponentType<IconBaseProps>

/** Iconos disponibles para las páginas (estilo Material "outlined"). La clave es lo que se guarda. */
export const ICONOS_PAGINA: { clave: string; nombre: string; Comp: Icono }[] = [
  { clave: 'description', nombre: 'Documento', Comp: MdOutlineDescription },
  { clave: 'event-note', nombre: 'Reunión', Comp: MdOutlineEventNote },
  { clave: 'edit-note', nombre: 'Apuntes', Comp: MdOutlineEditNote },
  { clave: 'menu-book', nombre: 'Guía', Comp: MdOutlineMenuBook },
  { clave: 'lightbulb', nombre: 'Idea', Comp: MdOutlineLightbulb },
  { clave: 'extension', nombre: 'Módulo', Comp: MdOutlineExtension },
  { clave: 'build', nombre: 'Herramienta', Comp: MdOutlineBuild },
  { clave: 'bug', nombre: 'Error', Comp: MdOutlineBugReport },
  { clave: 'check', nombre: 'Hecho', Comp: MdOutlineCheckCircle },
  { clave: 'checklist', nombre: 'Lista', Comp: MdChecklist },
  { clave: 'pin', nombre: 'Importante', Comp: MdOutlinePushPin },
  { clave: 'help', nombre: 'Duda', Comp: MdOutlineHelpOutline },
  { clave: 'phone', nombre: 'Llamada', Comp: MdOutlinePhone },
  { clave: 'groups', nombre: 'Equipo', Comp: MdOutlineGroups },
  { clave: 'handshake', nombre: 'Acuerdo', Comp: MdOutlineHandshake },
  { clave: 'person', nombre: 'Persona', Comp: MdOutlinePerson },
  { clave: 'badge', nombre: 'Credencial', Comp: MdOutlineBadge },
  { clave: 'rocket', nombre: 'Lanzamiento', Comp: MdOutlineRocketLaunch },
  { clave: 'lock', nombre: 'Privado', Comp: MdOutlineLock },
  { clave: 'security', nombre: 'Seguridad', Comp: MdOutlineSecurity },
  { clave: 'key', nombre: 'Accesos', Comp: MdOutlineVpnKey },
  { clave: 'chart', nombre: 'Gráfico', Comp: MdOutlineBarChart },
  { clave: 'analytics', nombre: 'Análisis', Comp: MdOutlineAnalytics },
  { clave: 'dashboard', nombre: 'Tablero', Comp: MdOutlineDashboard },
  { clave: 'settings', nombre: 'Configuración', Comp: MdOutlineSettings },
  { clave: 'tune', nombre: 'Ajustes', Comp: MdTune },
  { clave: 'science', nombre: 'Pruebas', Comp: MdOutlineScience },
  { clave: 'rule', nombre: 'Reglas', Comp: MdOutlineRule },
  { clave: 'assignment', nombre: 'Tarea', Comp: MdOutlineAssignment },
  { clave: 'attach', nombre: 'Adjunto', Comp: MdAttachFile },
  { clave: 'star', nombre: 'Favorito', Comp: MdOutlineStarOutline },
  { clave: 'fire', nombre: 'Urgente', Comp: MdOutlineLocalFireDepartment },
  { clave: 'bolt', nombre: 'Rápido', Comp: MdOutlineBolt },
  { clave: 'code', nombre: 'Código', Comp: MdOutlineCode },
  { clave: 'terminal', nombre: 'Consola', Comp: MdOutlineTerminal },
  { clave: 'api', nombre: 'API', Comp: MdOutlineApi },
  { clave: 'storage', nombre: 'Base de datos', Comp: MdOutlineStorage },
  { clave: 'cloud', nombre: 'Nube', Comp: MdOutlineCloud },
  { clave: 'memory', nombre: 'Sistema', Comp: MdOutlineMemory },
  { clave: 'sync', nombre: 'Integración', Comp: MdOutlineSyncAlt },
  { clave: 'web', nombre: 'Web', Comp: MdOutlineLanguage },
  { clave: 'phone-android', nombre: 'Móvil', Comp: MdOutlinePhoneAndroid },
  { clave: 'app', nombre: 'Aplicación', Comp: MdOutlineAppShortcut },
  { clave: 'design', nombre: 'Diseño', Comp: MdOutlineDesignServices },
  { clave: 'mail', nombre: 'Correo', Comp: MdOutlineMail },
  { clave: 'chat', nombre: 'Conversación', Comp: MdOutlineChat },
  { clave: 'calendar', nombre: 'Calendario', Comp: MdOutlineCalendarMonth },
  { clave: 'schedule', nombre: 'Horario', Comp: MdOutlineSchedule },
  { clave: 'history', nombre: 'Historial', Comp: MdHistory },
  { clave: 'flag', nombre: 'Hito', Comp: MdOutlineFlag },
  { clave: 'bookmark', nombre: 'Marcador', Comp: MdOutlineBookmarkBorder },
  { clave: 'folder', nombre: 'Carpeta', Comp: MdOutlineFolder },
  { clave: 'receipt', nombre: 'Factura', Comp: MdOutlineReceiptLong },
  { clave: 'payments', nombre: 'Pagos', Comp: MdOutlinePayments },
  { clave: 'cart', nombre: 'Compras', Comp: MdOutlineShoppingCart },
  { clave: 'store', nombre: 'Tienda', Comp: MdOutlineStore },
  { clave: 'inventory', nombre: 'Inventario', Comp: MdOutlineInventory2 },
  { clave: 'shipping', nombre: 'Despacho', Comp: MdOutlineLocalShipping },
  { clave: 'map', nombre: 'Ruta', Comp: MdOutlineMap },
  { clave: 'translate', nombre: 'Idiomas', Comp: MdOutlineTranslate },
  { clave: 'school', nombre: 'Capacitación', Comp: MdOutlineSchool },
]

export const COLORES_ICONO = ['#D91B24', '#EA580C', '#CA8A04', '#16A34A', '#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#64748B']

const MAPA = new Map(ICONOS_PAGINA.map((i) => [i.clave, i.Comp]))

/** Formato guardado: "mi:clave" o "mi:clave:#RRGGBB". Se aceptan también emojis antiguos (se muestran tal cual). */
export function armarIcono(clave: string, color: string | null): string {
  return color ? `mi:${clave}:${color}` : `mi:${clave}`
}

export function leerIcono(icono: string | null | undefined): { clave: string | null; color: string | null; emoji: string | null } {
  if (!icono) return { clave: null, color: null, emoji: null }
  if (icono.startsWith('mi:')) {
    const [, clave, color] = icono.split(':')
    return { clave: clave ?? null, color: color ?? null, emoji: null }
  }
  return { clave: null, color: null, emoji: icono }
}

/** Icono de una página: Material (con color) o, por compatibilidad, un emoji antiguo. Sin icono → documento. */
export function IconoPagina({ icono, size = 20, className }: { icono: string | null | undefined; size?: number; className?: string }) {
  const { clave, color, emoji } = leerIcono(icono)
  if (emoji) return <span className={className} style={{ fontSize: size * 0.9, lineHeight: 1 }}>{emoji}</span>
  const Comp = (clave && MAPA.get(clave)) || MdOutlineDescription
  return <Comp aria-hidden size={size} className={className} style={{ color: color ?? undefined }} />
}

interface SelectorProps {
  valor: string | null
  onElegir: (icono: string) => void
}

/** Cuadrícula para elegir icono + color de la página. */
export function SelectorIconoPagina({ valor, onElegir }: SelectorProps) {
  const actual = leerIcono(valor)
  const [color, setColor] = useState<string | null>(actual.color)
  const [filtro, setFiltro] = useState('')
  const f = filtro.trim().toLowerCase()
  const lista = ICONOS_PAGINA.filter((i) => !f || i.nombre.toLowerCase().includes(f) || i.clave.includes(f))

  return (
    <div className="tarjeta w-80 p-3 shadow-panel">
      <input className="input mb-2" placeholder="Buscar icono…" value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Buscar icono" autoFocus />
      <div className="mb-2 flex items-center gap-1.5">
        <button
          type="button"
          aria-label="Color por defecto"
          aria-pressed={color === null}
          onClick={() => setColor(null)}
          className={`h-5 w-5 rounded-full border-2 bg-texto ${color === null ? 'border-primario' : 'border-transparent'}`}
        />
        {COLORES_ICONO.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Color ${c}`}
            aria-pressed={color === c}
            onClick={() => setColor(c)}
            className={`h-5 w-5 rounded-full border-2 ${color === c ? 'border-texto' : 'border-transparent'}`}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
      <div className="grid max-h-56 grid-cols-8 gap-1 overflow-y-auto">
        {lista.map(({ clave, nombre, Comp }) => (
          <button
            key={clave}
            type="button"
            title={nombre}
            aria-label={nombre}
            aria-pressed={actual.clave === clave}
            onClick={() => onElegir(armarIcono(clave, color))}
            className={`flex h-9 w-9 items-center justify-center rounded-md hover:bg-elevado ${actual.clave === clave ? 'bg-primario/10 ring-1 ring-primario/40' : ''}`}
          >
            <Comp size={20} style={{ color: color ?? undefined }} />
          </button>
        ))}
        {lista.length === 0 && <p className="col-span-8 py-3 text-center text-xs text-suave">Sin resultados</p>}
      </div>
    </div>
  )
}
