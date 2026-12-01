import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { api } from '../api/cliente'
import { useAuth } from '../auth/AuthContext'
import { FotoUsuario } from './FotoUsuario'

/** Pantallas que se publican a los demás (deben coincidir con la lista del servidor: php/api/src/Presencia.php). */
export type VistaPresencia = 'rqs:tabla' | 'rqs:kanban' | 'rqs:calendario' | 'rqs:cronograma' | 'docs' | 'admin' | 'otra'

export interface Presente {
  usuarioId: number
  nombre: string
  vista: VistaPresencia
  /** Cursor en el Kanban, en píxeles del contenido del tablero (no de la ventana). */
  x: number | null
  y: number | null
  /** Código del RQ que está arrastrando, si arrastra uno. */
  arrastrando: string | null
  /** Segundos desde su última señal cuando llegó la respuesta. */
  edad: number
  /** Momento (ms) en que llegó la respuesta: sirve para saber cuánto ha pasado desde entonces. */
  recibido: number
}

interface Contexto {
  otros: Presente[]
  /** true si hay que preguntar muy seguido: estoy en el Kanban y hay alguien más en el Kanban. */
  rapido: MutableRefObject<boolean>
  publicarVista: (v: VistaPresencia) => void
  publicarCursor: (x: number, y: number) => void
  publicarArrastre: (codigo: string | null) => void
}

const Ctx = createContext<Contexto>({
  otros: [],
  rapido: { current: false },
  publicarVista: () => undefined,
  publicarCursor: () => undefined,
  publicarArrastre: () => undefined,
})

export const usePresencia = () => useContext(Ctx)

/** Publica en qué pantalla estás mientras el componente esté montado. */
export function usePublicarVista(vista: VistaPresencia) {
  const { publicarVista } = usePresencia()
  useEffect(() => {
    publicarVista(vista)
    return () => publicarVista('otra')
  }, [vista, publicarVista])
}

const espera = (ms: number) => new Promise((r) => window.setTimeout(r, ms))

/** Cada persona tiene siempre el mismo color. */
const COLORES = ['#2563eb', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#db2777', '#4f46e5', '#ca8a04']
export const colorDe = (id: number) => COLORES[id % COLORES.length]!

const ETIQUETA: Record<VistaPresencia, string> = {
  'rqs:tabla': 'en la tabla',
  'rqs:kanban': 'en el Kanban',
  'rqs:calendario': 'en el calendario',
  'rqs:cronograma': 'en el cronograma',
  docs: 'en Documentos',
  admin: 'en Administración',
  otra: 'en la plataforma',
}

interface Respuesta {
  activo: boolean
  presentes: Omit<Presente, 'recibido'>[]
}

/**
 * Presencia: quién está en la plataforma y, en el Kanban, dónde tiene el cursor. El hosting no admite conexiones permanentes,
 * así que cada navegador envía su estado y recibe el de los demás en la misma petición. En el Kanban con más gente se consulta cada
 * ~0,45 s mientras alguien mueve el cursor (y cada 1,5 s si todos están quietos; mover el ratón despierta el ciclo al instante), cada 3 s si
 * estás solo en el Kanban y cada 8 s en el resto (y no consulta nada con la pestaña oculta).
 */
export function PresenciaProvider({ children }: { children: ReactNode }) {
  const { usuario } = useAuth()
  const yo = usuario?.id
  const [otros, setOtros] = useState<Presente[]>([])
  const vista = useRef<VistaPresencia>('otra')
  const cursor = useRef<{ x: number; y: number } | null>(null)
  const cursorEnviado = useRef<{ x: number; y: number } | null>(null)
  const arrastrando = useRef<string | null>(null)
  const otrosRef = useRef<Presente[]>([])
  const rapido = useRef(false)
  const actividad = useRef(0) // última vez que se movió un cursor (el mío o el de otro): mientras haya movimiento se consulta más seguido
  const despertar = useRef<(() => void) | null>(null)

  const despertarCiclo = useCallback(() => despertar.current?.(), [])
  const publicarVista = useCallback(
    (v: VistaPresencia) => {
      vista.current = v
      despertarCiclo() // que los demás me vean en mi nueva pantalla enseguida
    },
    [despertarCiclo],
  )
  const publicarCursor = useCallback(
    (x: number, y: number) => {
      cursor.current = { x: Math.round(x), y: Math.round(y) }
      const quieto = Date.now() - actividad.current > 1200
      actividad.current = Date.now()
      if (quieto && rapido.current) despertarCiclo() // tras un rato quieto, el primer movimiento se envía enseguida
    },
    [despertarCiclo],
  )
  const publicarArrastre = useCallback(
    (codigo: string | null) => {
      arrastrando.current = codigo
      despertarCiclo()
    },
    [despertarCiclo],
  )

  useEffect(() => {
    if (yo === undefined) return
    let activo = true
    let fallos = 0

    async function ciclo() {
      while (activo) {
        let pausa = 8000
        if (document.hidden) {
          pausa = 3000 // pestaña oculta: no se publica nada (los demás ven que te fuiste a los 20 s)
        } else {
          try {
            const nuevo = cursor.current
            const enviado = cursorEnviado.current
            const mover = nuevo && (!enviado || enviado.x !== nuevo.x || enviado.y !== nuevo.y)
            const r = await api<Respuesta>('/api/presencia', {
              body: { vista: vista.current, ...(mover ? { cursor: nuevo } : {}), arrastrando: arrastrando.current },
            })
            if (!activo) return
            if (mover) cursorEnviado.current = nuevo
            const ahora = Date.now()
            const lista = r.presentes.map((p) => ({ ...p, recibido: ahora }))
            const previa = otrosRef.current
            const seMovio = lista.some((p) => {
              const q = previa.find((o) => o.usuarioId === p.usuarioId)
              return !q || q.x !== p.x || q.y !== p.y || q.arrastrando !== p.arrastrando || q.vista !== p.vista
            })
            if (seMovio || mover) actividad.current = ahora
            otrosRef.current = lista
            setOtros(lista)
            fallos = 0
            const enKanban = vista.current === 'rqs:kanban'
            const hayEnKanban = lista.some((o) => o.vista === 'rqs:kanban')
            rapido.current = r.activo && enKanban && hayEnKanban
            pausa = !r.activo ? 60_000 : rapido.current ? (ahora - actividad.current < 6000 ? 450 : 1500) : enKanban ? 3000 : lista.length > 0 ? 6000 : 8000
          } catch {
            if (!activo) return
            fallos++
            rapido.current = false
            pausa = Math.min(8000 * 2 ** Math.min(fallos, 3), 60_000)
          }
        }
        await Promise.race([espera(pausa), new Promise<void>((r) => (despertar.current = r))])
        despertar.current = null
      }
    }

    const alVolver = () => !document.hidden && despertar.current?.()
    document.addEventListener('visibilitychange', alVolver)
    void ciclo()
    return () => {
      activo = false
      rapido.current = false
      document.removeEventListener('visibilitychange', alVolver)
      despertar.current?.()
      otrosRef.current = []
    }
  }, [yo])

  // Si cierro sesión o cambio de usuario, no se queda nadie "presente" en pantalla.
  useEffect(() => {
    if (yo === undefined) setOtros([])
  }, [yo])

  const valor = useMemo<Contexto>(
    () => ({ otros, rapido, publicarVista, publicarCursor, publicarArrastre }),
    [otros, publicarVista, publicarCursor, publicarArrastre],
  )
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

/** Avatares de quienes están ahora en Requerimientos (cualquier vista), empezando por uno mismo (con anillo de color y «tú» al pasar el ratón). */
export function Presentes() {
  const { otros } = usePresencia()
  const { usuario } = useAuth()
  const aqui = otros.filter((o) => o.vista.startsWith('rqs:'))
  const todos = [
    ...(usuario ? [{ usuarioId: usuario.id, nombre: usuario.nombre, titulo: `${usuario.nombre} (tú)`, yo: true }] : []),
    ...aqui.map((p) => ({ usuarioId: p.usuarioId, nombre: p.nombre, titulo: `${p.nombre} · ${ETIQUETA[p.vista]}`, yo: false })),
  ]
  if (todos.length === 0) return null
  const visibles = todos.slice(0, 5)
  const resto = todos.length - visibles.length
  return (
    <div className="flex items-center" role="group" aria-label="Personas viendo los requerimientos">
      <div className="flex -space-x-2">
        {visibles.map((p) => (
          <FotoUsuario
            key={p.usuarioId}
            usuarioId={p.usuarioId}
            nombre={p.nombre}
            titulo={p.titulo}
            tam={32}
            className={`cursor-default ring-2 ${p.yo ? 'ring-primario' : 'ring-white'}`}
          />
        ))}
        {resto > 0 && (
          <span
            title={todos.slice(5).map((p) => p.nombre).join(', ')}
            className="flex h-8 w-8 cursor-default items-center justify-center rounded-full bg-elevado text-[11px] font-semibold text-suave ring-2 ring-white"
          >
            +{resto}
          </span>
        )}
      </div>
      <span className="sr-only">{todos.map((p) => p.nombre).join(', ')}</span>
    </div>
  )
}
/** Cursores de las demás personas sobre el Kanban. Se dibuja encima del tablero y no recibe clics. */
export function CursoresKanban({ desplazamientoX }: { desplazamientoX: number }) {
  const { otros } = usePresencia()
  const ahora = Date.now()
  const activos = otros.filter(
    (o) => o.vista === 'rqs:kanban' && o.x !== null && o.y !== null && o.edad + (ahora - o.recibido) / 1000 < 8,
  )
  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden" aria-hidden="true">
      {activos.map((p) => {
        const color = colorDe(p.usuarioId)
        return (
          <div
            key={p.usuarioId}
            className="absolute left-0 top-0"
            style={{ transform: `translate(${(p.x ?? 0) - desplazamientoX}px, ${p.y ?? 0}px)`, transition: 'transform 0.5s linear', willChange: 'transform' }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" className="drop-shadow" style={{ marginLeft: -2, marginTop: -2 }}>
              <path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill={color} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
            <span
              className="ml-4 -mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium text-white shadow"
              style={{ background: color }}
            >
              {p.nombre.split(' ')[0]}
              {p.arrastrando ? ` · arrastra ${p.arrastrando.slice(-4)}` : ''}
            </span>
          </div>
        )
      })}
    </div>
  )
}
