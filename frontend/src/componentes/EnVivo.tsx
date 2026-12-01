import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/cliente'
import type { EventoEnVivo } from '../api/tipos'
import { useAuth } from '../auth/AuthContext'
import { toast } from '../ui/toast'
import { usePresencia } from './Presencia'

const Ctx = createContext(false)

/** ¿Está activa la conexión en vivo con el servidor? */
export const useEnVivo = () => useContext(Ctx)

const espera = (ms: number) => new Promise((r) => window.setTimeout(r, ms))

/** Cada cuánto se pregunta por novedades: rápido con la pestaña a la vista, despacio cuando está oculta. */
const INTERVALO_VISIBLE_MS = 5_000
/** Con más gente en el Kanban se acelera para ver mover las tarjetas casi al momento. */
const INTERVALO_KANBAN_MS = 2_000
const INTERVALO_OCULTA_MS = 20_000

interface RespuestaEventos {
  actividad: number
  notificacion: number
  cambios: EventoEnVivo[]
  notificaciones: EventoEnVivo[]
  /** Hubo más novedades de las que caben en una respuesta: conviene refrescar todo. */
  exceso: boolean
}

/**
 * Se mantiene al día con el servidor preguntando cada pocos segundos qué cambió (el hosting no admite conexiones
 * abiertas). Cuando otro usuario cambia algo se refrescan grilla/tablero/calendario/panel, y si el cambio te involucra
 * aparece un aviso (además queda en la campana). Si se corta la conexión reintenta solo y, al volver, refresca todo.
 */
export function EnVivoProvider({ children }: { children: ReactNode }) {
  const { usuario } = useAuth()
  const qc = useQueryClient()
  const [params] = useSearchParams()
  const [conectado, setConectado] = useState(false)
  const { rapido } = usePresencia()
  const rqAbierto = useRef<number | null>(null)
  rqAbierto.current = params.get('rq') ? Number(params.get('rq')) : null
  const yo = usuario?.id

  useEffect(() => {
    if (yo === undefined) return
    let activo = true

    const refrescarTodo = () => void qc.invalidateQueries()

    const refrescarRq = (rqId: number | null, eliminado: boolean) => {
      for (const k of ['rqs', 'tablero', 'calendario', 'paginas', 'actividad', 'solicitudes', 'papelera', 'fases', 'misfases', 'atencion', 'kpis']) void qc.invalidateQueries({ queryKey: [k] })
      if (rqId === null) return
      if (eliminado) {
        // ya no existe: se descartan sus datos (y el panel abierto se cierra solo al recibir el 404)
        for (const k of ['historial', 'comentarios', 'checklist', 'adjuntos', 'impacto']) qc.removeQueries({ queryKey: [k, rqId] })
        void qc.invalidateQueries({ queryKey: ['rq', rqId] })
        return
      }
      for (const k of ['rq', 'historial', 'comentarios', 'checklist', 'adjuntos']) void qc.invalidateQueries({ queryKey: [k, rqId] })
    }

    function alEvento(nombre: 'cambio' | 'notificacion', ev: EventoEnVivo) {
      if (nombre === 'cambio') {
        refrescarRq(ev.rqId, ev.tipo === 'RQ_ELIMINADO')
        if (ev.actorId !== null && ev.actorId !== yo && rqAbierto.current === ev.rqId) toast.info(`${ev.actor} actualizó este RQ — ya ves los cambios`)
      } else {
        void qc.invalidateQueries({ queryKey: ['no-leidas'] })
        void qc.invalidateQueries({ queryKey: ['notificaciones'] })
        if (rqAbierto.current !== ev.rqId) toast.info(ev.mensaje)
      }
    }

    async function bucle() {
      let marcas: { actividad: number; notificacion: number } | null = null
      let fallos = 0
      while (activo) {
        try {
          const consulta: string = marcas ? `?actividad=${marcas.actividad}&notificacion=${marcas.notificacion}` : ''
          const r: RespuestaEventos = await api<RespuestaEventos>(`/api/eventos/desde${consulta}`)
          if (!activo) return
          if (fallos > 0) refrescarTodo() // se recuperó la conexión: ponerse al día por si se perdió algo
          fallos = 0
          setConectado(true)
          if (marcas !== null) {
            if (r.exceso) refrescarTodo()
            r.cambios.forEach((ev) => alEvento('cambio', ev))
            r.notificaciones.forEach((ev) => alEvento('notificacion', ev))
          }
          marcas = { actividad: r.actividad, notificacion: r.notificacion }
        } catch {
          if (!activo) return
          fallos++
          setConectado(false)
        }
        const base = document.hidden ? INTERVALO_OCULTA_MS : rapido.current ? INTERVALO_KANBAN_MS : INTERVALO_VISIBLE_MS
        await espera(fallos > 0 ? Math.min(base * 2 ** Math.min(fallos, 3), 60_000) : base)
      }
    }

    void bucle()
    return () => {
      activo = false
      setConectado(false)
    }
  }, [yo, qc, rapido])

  return <Ctx.Provider value={conectado}>{children}</Ctx.Provider>
}
