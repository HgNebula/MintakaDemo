import { forwardRef, useEffect, useImperativeHandle, useState, type ComponentType } from 'react'
import { Extension, type Editor, type Range } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { IcCita, IcImagen, IcLista, IcListaNumerada, IcLlamada, IcLlaves, IcSeparador, IcTabla, IcTareas, IcTexto } from '../ui/Iconos'

export interface ComandoBarra {
  titulo: string
  descripcion: string
  icono: ComponentType<{ size?: number }>
  /** Palabras extra para el filtro (además del título). */
  alias?: string
  aplicar: (editor: Editor, rango: Range) => void
}

/** Texto como icono (para "H1", "Aa"). */
const Glifo = (t: string) => {
  const G = () => <span className="text-[13px] font-bold leading-none">{t}</span>
  return G
}

/** Opciones del menú "/" (estilo Notion). `pedirImagen` abre el selector de archivos del editor. */
export function crearComandos(pedirImagen: () => void): ComandoBarra[] {
  const en = (editor: Editor, rango: Range) => editor.chain().focus().deleteRange(rango)
  return [
    { titulo: 'Texto', descripcion: 'Párrafo normal', icono: IcTexto, alias: 'parrafo texto', aplicar: (e, r) => en(e, r).setParagraph().run() },
    { titulo: 'Título 1', descripcion: 'Encabezado grande', icono: Glifo('H1'), alias: 'h1 encabezado heading', aplicar: (e, r) => en(e, r).setHeading({ level: 1 }).run() },
    { titulo: 'Título 2', descripcion: 'Encabezado mediano', icono: Glifo('H2'), alias: 'h2 encabezado heading', aplicar: (e, r) => en(e, r).setHeading({ level: 2 }).run() },
    { titulo: 'Título 3', descripcion: 'Encabezado pequeño', icono: Glifo('H3'), alias: 'h3 encabezado heading', aplicar: (e, r) => en(e, r).setHeading({ level: 3 }).run() },
    { titulo: 'Lista con viñetas', descripcion: 'Lista simple', icono: IcLista, alias: 'bullet lista', aplicar: (e, r) => en(e, r).toggleBulletList().run() },
    { titulo: 'Lista numerada', descripcion: 'Pasos en orden', icono: IcListaNumerada, alias: 'numero orden', aplicar: (e, r) => en(e, r).toggleOrderedList().run() },
    { titulo: 'Lista de tareas', descripcion: 'Casillas para marcar', icono: IcTareas, alias: 'todo checklist pendientes tareas', aplicar: (e, r) => en(e, r).toggleTaskList().run() },
    { titulo: 'Cita', descripcion: 'Resalta una frase', icono: IcCita, alias: 'quote', aplicar: (e, r) => en(e, r).toggleBlockquote().run() },
    { titulo: 'Llamada', descripcion: 'Caja destacada con icono', icono: IcLlamada, alias: 'callout nota aviso', aplicar: (e, r) => en(e, r).wrapIn('callout').run() },
    { titulo: 'Bloque de código', descripcion: 'Código con formato', icono: IcLlaves, alias: 'code sql', aplicar: (e, r) => en(e, r).toggleCodeBlock().run() },
    { titulo: 'Tabla', descripcion: 'Filas y columnas', icono: IcTabla, alias: 'table', aplicar: (e, r) => en(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { titulo: 'Separador', descripcion: 'Línea divisoria', icono: IcSeparador, alias: 'linea divider', aplicar: (e, r) => en(e, r).setHorizontalRule().run() },
    {
      titulo: 'Imagen',
      descripcion: 'Subir una imagen',
      icono: IcImagen,
      alias: 'foto captura',
      aplicar: (e, r) => {
        en(e, r).run()
        pedirImagen()
      },
    },
  ]
}

interface ListaProps {
  items: ComandoBarra[]
  command: (item: ComandoBarra) => void
}

interface ListaRef {
  onKeyDown: (e: KeyboardEvent) => boolean
}

const ListaComandos = forwardRef<ListaRef, ListaProps>(function ListaComandos({ items, command }, ref) {
  const [sel, setSel] = useState(0)
  useEffect(() => setSel(0), [items])

  useImperativeHandle(ref, () => ({
    onKeyDown: (e) => {
      if (items.length === 0) return false
      if (e.key === 'ArrowDown') {
        setSel((s) => (s + 1) % items.length)
        return true
      }
      if (e.key === 'ArrowUp') {
        setSel((s) => (s - 1 + items.length) % items.length)
        return true
      }
      if (e.key === 'Enter') {
        const it = items[sel]
        if (it) command(it)
        return true
      }
      return false
    },
  }))

  return (
    <div role="listbox" className="tarjeta max-h-72 w-72 overflow-y-auto p-1 shadow-panel">
      <p className="px-2 py-1 text-[11px] uppercase tracking-wide text-suave">Bloques básicos</p>
      {items.map((it, i) => (
        <button
          key={it.titulo}
          type="button"
          role="option"
          aria-selected={i === sel}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => command(it)}
          onMouseEnter={() => setSel(i)}
          className={`flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left ${i === sel ? 'bg-elevado' : ''}`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-borde bg-tarjeta text-suave">
            <it.icono size={18} />
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] font-medium">{it.titulo}</span>
            <span className="block truncate text-[11px] text-suave">{it.descripcion}</span>
          </span>
        </button>
      ))}
      {items.length === 0 && <p className="px-3 py-2 text-xs text-suave">Sin resultados</p>}
    </div>
  )
})

/** Extensión: al escribir "/" aparece el menú de bloques. */
export function ComandosBarra(comandos: ComandoBarra[]) {
  return Extension.create({
    name: 'comandosBarra',
    addProseMirrorPlugins() {
      return [
        Suggestion<ComandoBarra, ComandoBarra>({
          editor: this.editor,
          char: '/',
          startOfLine: false,
          allowSpaces: false,
          items: ({ query }) => {
            const q = query.trim().toLowerCase()
            return comandos.filter((c) => !q || `${c.titulo} ${c.alias ?? ''}`.toLowerCase().includes(q))
          },
          command: ({ editor, range, props }) => props.aplicar(editor, range),
          render: () => {
            let comp: ReactRenderer<ListaRef, ListaProps> | null = null
            const poner = (props: SuggestionProps<ComandoBarra, ComandoBarra>) => {
              const r = props.clientRect?.()
              if (!comp || !r) return
              const el = comp.element as HTMLElement
              el.style.position = 'fixed'
              el.style.zIndex = '80'
              el.style.left = `${Math.min(r.left, window.innerWidth - 300)}px`
              const abajo = r.bottom + 6
              el.style.top = `${abajo + 290 > window.innerHeight ? Math.max(8, r.top - 296) : abajo}px`
            }
            return {
              onStart: (props) => {
                comp = new ReactRenderer(ListaComandos, { props, editor: props.editor })
                document.body.appendChild(comp.element)
                poner(props)
              },
              onUpdate: (props) => {
                comp?.updateProps(props)
                poner(props)
              },
              onKeyDown: (props: SuggestionKeyDownProps) => {
                if (props.event.key === 'Escape') {
                  comp?.element.remove()
                  return true
                }
                return comp?.ref?.onKeyDown(props.event) ?? false
              },
              onExit: () => {
                comp?.element.remove()
                comp?.destroy()
                comp = null
              },
            }
          },
        }),
      ]
    },
  })
}
