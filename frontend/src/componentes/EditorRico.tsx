import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TableKit } from '@tiptap/extension-table'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import Placeholder from '@tiptap/extension-placeholder'
import { ApiError } from '../api/cliente'
import { Callout } from '../editor/Callout'
import { ComandosBarra, crearComandos } from '../editor/ComandosBarra'
import { ImagenBase } from '../editor/ImagenBase'
import { MdOutlineLink as IcEnlace } from 'react-icons/md'
import { IcCita, IcCodigo, IcEliminar, IcImagen, IcLista, IcListaNumerada, IcLlamada, IcLlaves, IcTabla, IcTareas } from '../ui/Iconos'
import { mensajeDeError, toast } from '../ui/toast'

export type EstadoGuardado = 'guardado' | 'pendiente' | 'guardando' | 'conflicto' | 'error'

interface Props {
  contenidoInicial: Record<string, unknown> | null
  editable: boolean
  /** Guarda el documento. Debe lanzar el error si falla (un ApiError 409 = conflicto de versión). */
  guardar: (contenido: Record<string, unknown>) => Promise<void>
  /** Sube una imagen y devuelve su URL (null si falló y ya se avisó). */
  subirImagen: (archivo: File) => Promise<string | null>
  placeholder?: string
  /** Se llama en cada cambio con el documento actual (para guardarlo junto con otros datos, ej. el título). */
  onCambio?: (contenido: Record<string, unknown>) => void
  onEstado?: (estado: EstadoGuardado) => void
  mostrarEstado?: boolean
  minimo?: number
}

const ETIQUETA_GUARDADO: Record<EstadoGuardado, string> = {
  guardado: 'Guardado',
  pendiente: 'Cambios sin guardar…',
  guardando: 'Guardando…',
  conflicto: 'Conflicto: alguien más editó este documento',
  error: 'Error al guardar',
}

/**
 * Editor tipo Notion (Tiptap): menú "/" de bloques, listas de tareas, llamadas, tablas, imágenes, código.
 * Guarda solo (1,5 s tras dejar de escribir) mediante `guardar`; el que lo usa decide a qué endpoint va.
 */
export function EditorRico({ contenidoInicial, editable, guardar, subirImagen, placeholder, onCambio, onEstado, mostrarEstado = true, minimo = 320 }: Props) {
  const [estado, setEstadoLocal] = useState<EstadoGuardado>('guardado')
  const temporizador = useRef<number | null>(null)
  const sucio = useRef(false)
  const guardando = useRef(false)
  const editorRef = useRef<Editor | null>(null)
  const entradaImagen = useRef<HTMLInputElement>(null)
  // Último documento editado: se guarda desde aquí (no desde el editor) porque al desmontar el editor ya está destruido.
  const ultimoJson = useRef<Record<string, unknown> | null>(null)
  const guardarRef = useRef(guardar)
  guardarRef.current = guardar
  const onCambioRef = useRef(onCambio)
  onCambioRef.current = onCambio

  const setEstado = setEstadoLocal
  const onEstadoRef = useRef(onEstado)
  onEstadoRef.current = onEstado
  // Avisar al padre DESPUÉS de renderizar (llamarlo dentro del actualizador de estado rompe las reglas de React).
  useEffect(() => {
    onEstadoRef.current?.(estado)
  }, [estado])

  const guardarAhora = useCallback(async () => {
    if (!sucio.current || guardando.current || !ultimoJson.current) return
    guardando.current = true
    sucio.current = false
    setEstado('guardando')
    try {
      await guardarRef.current(ultimoJson.current)
      setEstado(sucio.current ? 'pendiente' : 'guardado')
    } catch (e) {
      sucio.current = true
      if (e instanceof ApiError && e.status === 409) setEstado('conflicto')
      else {
        setEstado('error')
        toast.error(mensajeDeError(e))
      }
    } finally {
      guardando.current = false
    }
  }, [setEstado])

  const insertarImagen = useCallback(
    async (archivo: File) => {
      const url = await subirImagen(archivo)
      if (url) editorRef.current?.chain().focus().setImage({ src: url }).run()
    },
    [subirImagen],
  )

  const extensiones = useMemo(
    () => [
      StarterKit,
      TableKit.configure({ table: { resizable: false } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Callout,
      ImagenBase,
      Placeholder.configure({ placeholder: placeholder ?? 'Escribe aquí… o presiona "/" para ver los bloques' }),
      ComandosBarra(crearComandos(() => entradaImagen.current?.click())),
    ],
    [placeholder],
  )

  const editor = useEditor({
    editable,
    extensions: extensiones,
    content: contenidoInicial ?? undefined,
    editorProps: {
      handlePaste: (_view, ev) => {
        const archivo = Array.from(ev.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
        if (!archivo || !editable) return false
        void insertarImagen(archivo)
        return true
      },
      handleDrop: (_view, ev) => {
        const archivo = Array.from(ev.dataTransfer?.files ?? []).find((f) => f.type.startsWith('image/'))
        if (!archivo || !editable) return false
        void insertarImagen(archivo)
        return true
      },
    },
    onUpdate: ({ editor }) => {
      const json = editor.getJSON() as Record<string, unknown>
      ultimoJson.current = json
      onCambioRef.current?.(json)
      sucio.current = true
      setEstado((e) => (e === 'conflicto' ? e : 'pendiente'))
      if (temporizador.current) window.clearTimeout(temporizador.current)
      temporizador.current = window.setTimeout(() => void guardarAhora(), 1500)
    },
  })

  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  // Al cerrar / cambiar de documento se guarda lo pendiente.
  useEffect(
    () => () => {
      if (temporizador.current) window.clearTimeout(temporizador.current)
      void guardarAhora()
    },
    [guardarAhora],
  )

  if (!editor) return null

  return (
    <div className="editor-rico">
      {editable && <Barra editor={editor} onImagen={() => entradaImagen.current?.click()} />}
      <div className={`border border-borde bg-tarjeta px-4 py-3 ${editable ? 'rounded-b-lg' : 'rounded-lg'}`}>
        <EditorContent editor={editor} style={{ ['--minimo' as string]: `${minimo}px` }} />
      </div>
      <input
        ref={entradaImagen}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        onChange={(e) => {
          const archivo = e.target.files?.[0]
          e.target.value = ''
          if (archivo) void insertarImagen(archivo)
        }}
      />
      {mostrarEstado && (
        <p className={`mt-2 text-xs ${estado === 'conflicto' || estado === 'error' ? 'text-error' : 'text-suave'}`}>
          {editable ? ETIQUETA_GUARDADO[estado] : 'Solo lectura'}
          {estado === 'conflicto' && (
            <button className="ml-2 underline" onClick={() => window.location.reload()}>
              Recargar
            </button>
          )}
        </p>
      )}
    </div>
  )
}

function Boton({ activo, onClick, children, titulo }: { activo?: boolean; onClick: () => void; children: ReactNode; titulo: string }) {
  return (
    <button
      type="button"
      title={titulo}
      aria-label={titulo}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-7 min-w-7 items-center justify-center gap-1 rounded px-1.5 text-xs font-semibold transition-colors ${
        activo ? 'bg-primario/15 text-primario' : 'text-suave hover:bg-elevado hover:text-texto'
      }`}
    >
      {children}
    </button>
  )
}

function Barra({ editor, onImagen }: { editor: Editor; onImagen: () => void }) {
  const c = () => editor.chain().focus()
  const enTabla = editor.isActive('table')

  function enlace() {
    const previo = (editor.getAttributes('link').href as string | undefined) ?? ''
    const url = window.prompt('Dirección del enlace (déjala vacía para quitarlo)', previo)
    if (url === null) return
    if (url.trim() === '') c().extendMarkRange('link').unsetLink().run()
    else if (/^(https?:\/\/|mailto:)/i.test(url.trim())) c().extendMarkRange('link').setLink({ href: url.trim() }).run()
    else toast.error('El enlace debe empezar con http://, https:// o mailto:')
  }

  const Sep = () => <span className="mx-1 h-4 w-px bg-borde" />

  return (
    <div className="flex flex-wrap items-center gap-0.5 rounded-t-lg border border-b-0 border-borde bg-lateral px-2 py-1.5">
      <Boton titulo="Título 1" activo={editor.isActive('heading', { level: 1 })} onClick={() => c().toggleHeading({ level: 1 }).run()}>H1</Boton>
      <Boton titulo="Título 2" activo={editor.isActive('heading', { level: 2 })} onClick={() => c().toggleHeading({ level: 2 }).run()}>H2</Boton>
      <Boton titulo="Título 3" activo={editor.isActive('heading', { level: 3 })} onClick={() => c().toggleHeading({ level: 3 }).run()}>H3</Boton>
      <Sep />
      <Boton titulo="Negrita" activo={editor.isActive('bold')} onClick={() => c().toggleBold().run()}><span className="font-bold">B</span></Boton>
      <Boton titulo="Cursiva" activo={editor.isActive('italic')} onClick={() => c().toggleItalic().run()}><span className="italic">I</span></Boton>
      <Boton titulo="Subrayado" activo={editor.isActive('underline')} onClick={() => c().toggleUnderline().run()}><span className="underline">U</span></Boton>
      <Boton titulo="Enlace" activo={editor.isActive('link')} onClick={enlace}><IcEnlace size={16} /></Boton>
      <Boton titulo="Código en línea" activo={editor.isActive('code')} onClick={() => c().toggleCode().run()}><IcCodigo size={16} /></Boton>
      <Sep />
      <Boton titulo="Lista con viñetas" activo={editor.isActive('bulletList')} onClick={() => c().toggleBulletList().run()}><IcLista size={16} /></Boton>
      <Boton titulo="Lista numerada" activo={editor.isActive('orderedList')} onClick={() => c().toggleOrderedList().run()}><IcListaNumerada size={16} /></Boton>
      <Boton titulo="Lista de tareas" activo={editor.isActive('taskList')} onClick={() => c().toggleTaskList().run()}><IcTareas size={16} /></Boton>
      <Boton titulo="Llamada" activo={editor.isActive('callout')} onClick={() => (editor.isActive('callout') ? c().lift('callout').run() : c().wrapIn('callout').run())}><IcLlamada size={16} /></Boton>
      <Boton titulo="Cita" activo={editor.isActive('blockquote')} onClick={() => c().toggleBlockquote().run()}><IcCita size={16} /></Boton>
      <Boton titulo="Bloque de código" activo={editor.isActive('codeBlock')} onClick={() => c().toggleCodeBlock().run()}><IcLlaves size={16} /></Boton>
      <Sep />
      <Boton titulo="Insertar tabla" onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><IcTabla size={16} /></Boton>
      {enTabla && (
        <>
          <Boton titulo="Agregar columna" onClick={() => c().addColumnAfter().run()}>+Col</Boton>
          <Boton titulo="Agregar fila" onClick={() => c().addRowAfter().run()}>+Fila</Boton>
          <Boton titulo="Eliminar columna" onClick={() => c().deleteColumn().run()}>−Col</Boton>
          <Boton titulo="Eliminar fila" onClick={() => c().deleteRow().run()}>−Fila</Boton>
          <Boton titulo="Eliminar tabla" onClick={() => c().deleteTable().run()}><IcEliminar size={16} /></Boton>
        </>
      )}
      <Sep />
      <Boton titulo="Insertar imagen" onClick={onImagen}><IcImagen size={16} /></Boton>
    </div>
  )
}
