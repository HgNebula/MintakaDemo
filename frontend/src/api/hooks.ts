import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, aQuery } from './cliente'
import type {
  Adjunto,
  CamposEditables,
  ColumnaTablero,
  Calendario,
  Comentario,
  ItemChecklist,
  Notificacion,
  ConfigAuth,
  Flujo,
  Kpis,
  FiltrosRq,
  HistorialItem,
  ItemCatalogo,
  Pagina,
  RqDetalle,
  RqResumen,
  Usuario,
} from './tipos'

export interface ParamsLista extends FiltrosRq {
  pagina: number
  tamano: number
  orden: string
  dir: 'asc' | 'desc'
}

// ---- datos de referencia (cambian poco) ----
const REF = { staleTime: 5 * 60_000 }

export const useConfigAuth = () => useQuery({ queryKey: ['auth-config'], queryFn: () => api<ConfigAuth>('/api/auth/config') })
export const useFlujo = () => useQuery({ queryKey: ['flujo'], queryFn: () => api<Flujo>('/api/flujo'), ...REF })
export const useClientes = () =>
  useQuery({ queryKey: ['clientes'], queryFn: () => api<ItemCatalogo[]>('/api/clientes'), ...REF })
export const useHerramientas = () =>
  useQuery({ queryKey: ['herramientas'], queryFn: () => api<ItemCatalogo[]>('/api/herramientas'), ...REF })
export const useUsuarios = () => useQuery({ queryKey: ['usuarios'], queryFn: () => api<Usuario[]>('/api/usuarios'), ...REF })

// ---- RQs ----
export const useRqs = (p: ParamsLista) =>
  useQuery({
    queryKey: ['rqs', p],
    queryFn: () => api<Pagina<RqResumen>>(`/api/rqs${aQuery({ ...p })}`),
    placeholderData: keepPreviousData,
  })

export const useTablero = (f: FiltrosRq, activo: boolean) =>
  useQuery({
    queryKey: ['tablero', f],
    queryFn: () =>
      api<ColumnaTablero[]>(
        `/api/rqs/tablero${aQuery({ q: f.q, clienteId: f.clienteId, herramientaId: f.herramientaId, responsableId: f.responsableId })}`,
      ),
    enabled: activo,
    placeholderData: keepPreviousData,
  })

export const useRq = (id: number | null) =>
  useQuery({ queryKey: ['rq', id], queryFn: () => api<RqDetalle>(`/api/rqs/${id}`), enabled: id !== null })

export const useHistorial = (id: number) =>
  useQuery({ queryKey: ['historial', id], queryFn: () => api<HistorialItem[]>(`/api/rqs/${id}/historial`) })

export const useAdjuntos = (id: number) =>
  useQuery({ queryKey: ['adjuntos', id], queryFn: () => api<Adjunto[]>(`/api/rqs/${id}/adjuntos`) })

/** Invalida todo lo que depende de un RQ tras una mutación. */
function useRefrescar() {
  const qc = useQueryClient()
  return (id?: number) => {
    void qc.invalidateQueries({ queryKey: ['rqs'] })
    void qc.invalidateQueries({ queryKey: ['tablero'] })
    void qc.invalidateQueries({ queryKey: ['calendario'] })
    void qc.invalidateQueries({ queryKey: ['kpis'] })
    if (id !== undefined) {
      void qc.invalidateQueries({ queryKey: ['rq', id] })
      void qc.invalidateQueries({ queryKey: ['historial', id] })
    }
  }
}

export function useCrearRq() {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: (req: Partial<CamposEditables> & { titulo: string; responsableIds?: number[]; codigo?: string }) =>
      api<RqDetalle>('/api/rqs', { body: req }),
    onSuccess: () => refrescar(),
  })
}

export function useActualizarRq() {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, ...req }: CamposEditables & { id: number; version: number }) =>
      api<RqDetalle>(`/api/rqs/${id}`, { method: 'PUT', body: req }),
    onSuccess: (_d, v) => refrescar(v.id),
  })
}

export function useTransicion() {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, estadoDestinoId, comentario }: { id: number; estadoDestinoId: number; comentario?: string }) =>
      api<RqDetalle>(`/api/rqs/${id}/transicion`, { body: { estadoDestinoId, comentario } }),
    onSuccess: (_d, v) => refrescar(v.id),
  })
}

/** Indicadores (solo coordinador/administrador). No se refrescan solos más de una vez por minuto: el hosting se comparte. */
export function useKpis() {
  return useQuery({ queryKey: ['kpis'], queryFn: () => api<Kpis>('/api/kpis'), staleTime: 60_000, refetchInterval: 60_000 })
}

export function useResponsables() {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, usuarioIds, fechaInicio, fechaFin, version }: { id: number; usuarioIds: number[]; fechaInicio?: string | null; fechaFin?: string | null; version?: number }) =>
      api<RqDetalle>(`/api/rqs/${id}/responsables`, { method: 'PUT', body: { usuarioIds, fechaInicio, fechaFin, version } }),
    onSuccess: (_d, v) => refrescar(v.id),
  })
}

export function useEliminarRq() {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: (id: number) => api<void>(`/api/rqs/${id}`, { method: 'DELETE' }),
    onSuccess: () => refrescar(),
  })
}

export function useSubirAdjunto(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (archivo: File) => {
      const form = new FormData()
      form.append('archivo', archivo)
      return api<Adjunto>(`/api/rqs/${id}/adjuntos`, { form })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['adjuntos', id] }),
  })
}

export function useEliminarAdjunto(rqId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<void>(`/api/adjuntos/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['adjuntos', rqId] }),
  })
}

// ---- comentarios y checklist ----
export const useComentarios = (id: number) =>
  useQuery({ queryKey: ['comentarios', id], queryFn: () => api<Comentario[]>(`/api/rqs/${id}/comentarios`) })

export function useComentar(id: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (texto: string) => api<Comentario>(`/api/rqs/${id}/comentarios`, { body: { texto } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['comentarios', id] })
      void qc.invalidateQueries({ queryKey: ['rqs'] })
      void qc.invalidateQueries({ queryKey: ['tablero'] })
    },
  })
}

export function useBorrarComentario(rqId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<void>(`/api/comentarios/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['comentarios', rqId] })
      void qc.invalidateQueries({ queryKey: ['rqs'] })
      void qc.invalidateQueries({ queryKey: ['tablero'] })
    },
  })
}

export const useChecklist = (id: number) =>
  useQuery({ queryKey: ['checklist', id], queryFn: () => api<ItemChecklist[]>(`/api/rqs/${id}/checklist`) })

/** Mutaciones del checklist; todas refrescan lista y contadores (n/m) de grilla y tablero. */
export function useChecklistAcciones(rqId: number) {
  const qc = useQueryClient()
  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ['checklist', rqId] })
    void qc.invalidateQueries({ queryKey: ['rqs'] })
    void qc.invalidateQueries({ queryKey: ['tablero'] })
  }
  return {
    agregar: useMutation({
      mutationFn: ({ texto, responsableId }: { texto: string; responsableId?: number | null }) =>
        api<ItemChecklist>(`/api/rqs/${rqId}/checklist`, { body: { texto, responsableId } }),
      onSuccess: refrescar,
    }),
    actualizar: useMutation({
      mutationFn: ({ id, ...cambios }: { id: number; texto?: string; hecho?: boolean; responsableId?: number | null }) =>
        api<ItemChecklist>(`/api/checklist/${id}`, { method: 'PUT', body: cambios }),
      onSuccess: refrescar,
    }),
    borrar: useMutation({
      mutationFn: (id: number) => api<void>(`/api/checklist/${id}`, { method: 'DELETE' }),
      onSuccess: refrescar,
    }),
  }
}

// ---- calendario / cronograma ----
export const useCalendario = (f: FiltrosRq, desde: string, hasta: string) =>
  useQuery({
    queryKey: ['calendario', f, desde, hasta],
    queryFn: () =>
      api<Calendario>(
        `/api/rqs/calendario${aQuery({
          desde,
          hasta,
          q: f.q,
          clienteId: f.clienteId,
          herramientaId: f.herramientaId,
          estadoId: f.estadoId,
          responsableId: f.responsableId,
        })}`,
      ),
    placeholderData: keepPreviousData,
  })

/** Sube un adjunto a un RQ (uso imperativo: el RQ puede acabar de crearse). */
export function subirAdjunto(rqId: number, archivo: File) {
  const form = new FormData()
  form.append('archivo', archivo)
  return api<Adjunto>(`/api/rqs/${rqId}/adjuntos`, { form })
}

// ---- notificaciones ----
export const useNoLeidas = () =>
  useQuery({
    queryKey: ['no-leidas'],
    queryFn: () => api<{ cantidad: number }>('/api/notificaciones/no-leidas'),
    refetchInterval: 120_000, // respaldo por si se cae la conexión en vivo
  })

export const useNotificaciones = (activo: boolean) =>
  useQuery({
    queryKey: ['notificaciones'],
    queryFn: () => api<Notificacion[]>('/api/notificaciones?limite=30'),
    enabled: activo,
  })

export function useMarcarLeidas() {
  const qc = useQueryClient()
  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ['notificaciones'] })
    void qc.invalidateQueries({ queryKey: ['no-leidas'] })
  }
  return {
    una: useMutation({ mutationFn: (id: number) => api<void>(`/api/notificaciones/${id}/leida`, { method: 'POST' }), onSuccess: refrescar }),
    todas: useMutation({ mutationFn: () => api<void>('/api/notificaciones/leer-todas', { method: 'POST' }), onSuccess: refrescar }),
  }
}
