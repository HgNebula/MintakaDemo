import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, aQuery } from './cliente'
import type { RqDetalle } from './tipos'

// ---------------------------------------------------------------- páginas (notas estilo Notion)

export type AmbitoPagina = 'RQ' | 'PRIVADA' | 'COMPARTIDA'

export interface PaginaResumen {
  id: number
  titulo: string
  icono: string | null
  ambito: AmbitoPagina
  rqId: number | null
  rqCodigo: string | null
  extracto: string | null
  autor: string
  autorId: number
  actualizadoEn: string
}

export interface PaginaDetalle {
  pagina: PaginaResumen
  contenido: Record<string, unknown> | null
  version: number
  puedeEditar: boolean
}

export interface ParamsPaginas {
  ambito?: AmbitoPagina
  rqId?: number
  q?: string
}

export const usePaginas = (p: ParamsPaginas, activo = true) =>
  useQuery({
    queryKey: ['paginas', p],
    queryFn: () => api<PaginaResumen[]>(`/api/paginas${aQuery({ ...p })}`),
    enabled: activo,
  })

export const usePagina = (id: number | null) =>
  useQuery({ queryKey: ['pagina', id], queryFn: () => api<PaginaDetalle>(`/api/paginas/${id}`), enabled: id !== null, staleTime: 0 })

export function usePaginaAcciones() {
  const qc = useQueryClient()
  const refrescar = () => void qc.invalidateQueries({ queryKey: ['paginas'] })
  return {
    crear: useMutation({
      mutationFn: (req: { titulo: string; icono?: string; ambito: AmbitoPagina; rqId?: number; contenido?: Record<string, unknown> }) =>
        api<PaginaDetalle>('/api/paginas', { body: req }),
      onSuccess: refrescar,
    }),
    eliminar: useMutation({
      mutationFn: (id: number) => api<void>(`/api/paginas/${id}`, { method: 'DELETE' }),
      onSuccess: refrescar,
    }),
  }
}

// ---------------------------------------------------------------- imágenes, portada y fondo

export async function subirImagenSuelta(archivo: File): Promise<string> {
  const form = new FormData()
  form.append('archivo', archivo)
  return (await api<{ url: string }>('/api/imagenes', { form })).url
}

export function usePortada(rqId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (req: { url?: string | null; color?: string | null }) =>
      api<RqDetalle>(`/api/rqs/${rqId}/portada`, { method: 'PUT', body: req }),
    onSuccess: () => {
      for (const k of ['rqs', 'tablero', 'calendario']) void qc.invalidateQueries({ queryKey: [k] })
      void qc.invalidateQueries({ queryKey: ['rq', rqId] })
    },
  })
}

export const useFondo = () =>
  useQuery({ queryKey: ['fondo'], queryFn: () => api<{ fondo: string | null }>('/api/preferencias/fondo'), staleTime: 5 * 60_000 })

export function useCambiarFondo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (fondo: string | null) => api<{ fondo: string | null }>('/api/preferencias/fondo', { method: 'PUT', body: { fondo } }),
    onSuccess: (r) => qc.setQueryData(['fondo'], r),
  })
}

// ---------------------------------------------------------------- actividad

export interface ActividadItem {
  id: number
  rqId: number | null
  tipo: string
  mensaje: string
  creadoEn: string
}

export const useActividad = (activo: boolean) =>
  useQuery({ queryKey: ['actividad'], queryFn: () => api<ActividadItem[]>('/api/actividad?limite=40'), enabled: activo })

// ---------------------------------------------------------------- eliminación con aprobación

export interface Impacto {
  rqId: number
  codigo: string
  titulo: string
  tieneEspecificacion: boolean
  extracto: string | null
  notas: number
  tituloNotas: string[]
  adjuntos: number
  comentarios: number
  checklistTotal: number
  checklistHechos: number
  responsables: number
  solicitudPendiente: boolean
}

export interface Solicitud {
  id: number
  rqId: number
  rqCodigo: string
  rqTitulo: string
  solicitante: string
  motivo: string
  estado: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA'
  resueltoPor: string | null
  comentarioAdmin: string | null
  creadoEn: string
  resueltoEn: string | null
}

export interface RqEliminado {
  id: number
  codigo: string
  titulo: string
  estado: string
  eliminadoEn: string
}

export const useImpacto = (rqId: number | null) =>
  useQuery({ queryKey: ['impacto', rqId], queryFn: () => api<Impacto>(`/api/rqs/${rqId}/impacto-eliminacion`), enabled: rqId !== null, staleTime: 0 })

export const useSolicitudes = (estado: 'PENDIENTE' | 'RESUELTAS', activo = true) =>
  useQuery({
    queryKey: ['solicitudes', estado],
    queryFn: () => api<Solicitud[]>(`/api/solicitudes-eliminacion?estado=${estado === 'PENDIENTE' ? 'PENDIENTE' : 'APROBADA'}`),
    enabled: activo,
  })

export const usePapelera = (activo = true) =>
  useQuery({ queryKey: ['papelera'], queryFn: () => api<RqEliminado[]>('/api/papelera'), enabled: activo })

export function useEliminacionAcciones() {
  const qc = useQueryClient()
  const refrescar = () => {
    for (const k of ['solicitudes', 'papelera', 'rqs', 'tablero', 'calendario', 'no-leidas', 'notificaciones']) {
      void qc.invalidateQueries({ queryKey: [k] })
    }
  }
  return {
    solicitar: useMutation({
      mutationFn: ({ rqId, motivo }: { rqId: number; motivo: string }) =>
        api<Solicitud>(`/api/rqs/${rqId}/solicitud-eliminacion`, { body: { motivo } }),
      onSuccess: refrescar,
    }),
    aprobar: useMutation({
      mutationFn: ({ id, comentario }: { id: number; comentario?: string }) =>
        api<Solicitud>(`/api/solicitudes-eliminacion/${id}/aprobar`, { body: { comentario } }),
      onSuccess: refrescar,
    }),
    rechazar: useMutation({
      mutationFn: ({ id, comentario }: { id: number; comentario?: string }) =>
        api<Solicitud>(`/api/solicitudes-eliminacion/${id}/rechazar`, { body: { comentario } }),
      onSuccess: refrescar,
    }),
    restaurar: useMutation({
      mutationFn: (id: number) => api<void>(`/api/papelera/${id}/restaurar`, { method: 'POST' }),
      onSuccess: refrescar,
    }),
  }
}
