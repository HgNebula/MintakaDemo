import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../api/cliente'
import { subirImagenSuelta, usePagina, usePaginaAcciones, type PaginaDetalle } from '../api/hooksExtra'
import { useAuth } from '../auth/AuthContext'
import { fechaHora } from '../ui/formato'
import { mensajeDeError, toast } from '../ui/toast'
import { IcAbrirExterno, IcCandado } from '../ui/Iconos'
import { IconoPagina, SelectorIconoPagina } from '../ui/IconosPagina'
import { EditorRico, type EstadoGuardado } from './EditorRico'

interface Props {
  id: number
  /** Dentro del panel del RQ: más compacto y con enlace a pantalla completa. */
  compacto?: boolean
  onEliminada?: () => void
}

/** Una página estilo Notion: icono, título grande y editor. Todo se guarda solo. */
export function PaginaEditor({ id, compacto, onEliminada }: Props) {
  const { data, isLoading, error } = usePagina(id)
  if (isLoading) return <p className="p-6 text-suave">Cargando…</p>
  if (error || !data) return <p className="p-6 text-error">{error ? mensajeDeError(error) : 'No se encontró la página'}</p>
  return <Cuerpo key={id} detalle={data} compacto={compacto} onEliminada={onEliminada} />
}

function Cuerpo({ detalle, compacto, onEliminada }: { detalle: PaginaDetalle; compacto?: boolean; onEliminada?: () => void }) {
  const { usuario, puede } = useAuth()
  const qc = useQueryClient()
  const { eliminar } = usePaginaAcciones()
  const p = detalle.pagina
  const editable = detalle.puedeEditar
  const [titulo, setTitulo] = useState(p.titulo)
  const [icono, setIcono] = useState(p.icono)
  const [eligiendoIcono, setEligiendoIcono] = useState(false)
  const [estado, setEstado] = useState<EstadoGuardado>('guardado')

  // Todo lo que se guarda vive en refs para que el guardado automático siempre use lo último.
  const tituloRef = useRef(p.titulo)
  const iconoRef = useRef(p.icono)
  const jsonRef = useRef<Record<string, unknown> | null>(detalle.contenido)
  const version = useRef(detalle.version)
  const cola = useRef<Promise<void>>(Promise.resolve())
  const temporizador = useRef<number | null>(null)

  const guardarTodo = useCallback(() => {
    // Las peticiones se encolan: cada una usa la versión que dejó la anterior.
    const tarea = cola.current.then(async () => {
      const r = await api<PaginaDetalle>(`/api/paginas/${p.id}`, {
        method: 'PUT',
        body: { titulo: tituloRef.current, icono: iconoRef.current, contenido: jsonRef.current ?? undefined, version: version.current },
      })
      version.current = r.version
      void qc.invalidateQueries({ queryKey: ['paginas'] })
    })
    cola.current = tarea.catch(() => undefined)
    return tarea
  }, [p.id, qc])

  const programarTitulo = () => {
    setEstado('pendiente')
    if (temporizador.current) window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => {
      setEstado('guardando')
      guardarTodo()
        .then(() => setEstado('guardado'))
        .catch((e) => setEstado(e instanceof ApiError && e.status === 409 ? 'conflicto' : 'error'))
    }, 900)
  }

  // Al salir, el título pendiente se guarda
  useEffect(
    () => () => {
      if (temporizador.current) {
        window.clearTimeout(temporizador.current)
        void guardarTodo().catch(() => undefined)
      }
    },
    [guardarTodo],
  )

  const esMia = usuario?.id === p.autorId
  const puedeBorrar = esMia || (puede('ADMIN') && p.ambito !== 'PRIVADA')

  return (
    <article className={compacto ? '' : 'mx-auto w-full max-w-3xl px-6 py-8'}>
      <div className="mb-1 flex items-center gap-2 text-xs text-suave">
        <span className="rounded bg-elevado px-1.5 py-0.5">
          {p.ambito === 'RQ' ? `Nota de ${p.rqCodigo}` : p.ambito === 'PRIVADA' ? <span className="inline-flex items-center gap-1"><IcCandado size={12} /> Privada</span> : 'Compartida'}
        </span>
        {/* Desde Documentos se puede saltar al RQ al que pertenece la nota (dentro del propio RQ no hace falta). */}
        {p.ambito === 'RQ' && p.rqId && !compacto && (
          <Link to={`/?rq=${p.rqId}`} className="inline-flex items-center gap-1 rounded bg-primario/10 px-1.5 py-0.5 font-medium text-primario hover:bg-primario/20">
            Ir al RQ {p.rqCodigo} <IcAbrirExterno size={12} />
          </Link>
        )}
        <span>
          {p.autor} · editada {fechaHora(p.actualizadoEn)}
        </span>
        <span className="ml-auto">
          {estado === 'guardado' && 'Guardado'}
          {estado === 'pendiente' && 'Sin guardar…'}
          {estado === 'guardando' && 'Guardando…'}
          {estado === 'conflicto' && <span className="text-error">Conflicto: alguien más la editó. Recarga.</span>}
          {estado === 'error' && <span className="text-error">Error al guardar</span>}
        </span>
        {compacto && (
          <Link to={`/documentos/${p.id}`} className="text-primario hover:underline">
            <span className="inline-flex items-center gap-1">Abrir completa <IcAbrirExterno size={12} /></span>
          </Link>
        )}
        {puedeBorrar && (
          <button
            className="text-suave hover:text-error"
            onClick={() => {
              if (!window.confirm(`¿Eliminar la página «${p.titulo}»?`)) return
              eliminar.mutate(p.id, {
                onSuccess: () => {
                  toast.ok('Página eliminada')
                  onEliminada?.()
                },
                onError: (e) => toast.error(mensajeDeError(e)),
              })
            }}
          >
            Eliminar
          </button>
        )}
      </div>

      <div className="relative mb-3 flex items-start gap-3">
        <button
          type="button"
          className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-3xl ${editable ? 'hover:bg-elevado' : ''}`}
          disabled={!editable}
          aria-label="Cambiar icono"
          onClick={() => setEligiendoIcono((v) => !v)}
        >
          <IconoPagina icono={icono} size={36} className={icono ? '' : 'text-suave'} />
        </button>
        {eligiendoIcono && (
          <div className="absolute left-0 top-16 z-20">
            <SelectorIconoPagina
              valor={icono}
              onElegir={(nuevo) => {
                setIcono(nuevo)
                iconoRef.current = nuevo
                setEligiendoIcono(false)
                programarTitulo()
              }}
            />
          </div>
        )}
        <input
          className="min-w-0 flex-1 bg-transparent font-display text-3xl font-extrabold tracking-tight outline-none placeholder:text-suave/50"
          value={titulo}
          readOnly={!editable}
          maxLength={200}
          placeholder="Sin título"
          aria-label="Título de la página"
          onChange={(e) => {
            setTitulo(e.target.value)
            tituloRef.current = e.target.value
            programarTitulo()
          }}
        />
      </div>

      <EditorRico
        contenidoInicial={detalle.contenido}
        editable={editable}
        minimo={compacto ? 220 : 420}
        mostrarEstado={false}
        placeholder='Escribe aquí… presiona "/" para ver los bloques'
        subirImagen={async (f) => {
          try {
            return await subirImagenSuelta(f)
          } catch (e) {
            toast.error(mensajeDeError(e))
            return null
          }
        }}
        onCambio={(j) => {
          jsonRef.current = j
        }}
        onEstado={setEstado}
        guardar={async () => {
          await guardarTodo()
        }}
      />
    </article>
  )
}
