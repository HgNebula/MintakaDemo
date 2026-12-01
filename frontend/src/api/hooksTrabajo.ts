import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, aQuery } from './cliente'
import type { Atencion, Fase, EstadoFase, Soporte } from './tipos'

// ---------------------------------------------------------------- fases de un RQ

export const useFases = (rqId: number) => useQuery({ queryKey: ['fases', rqId], queryFn: () => api<Fase[]>(`/api/rqs/${rqId}/fases`) })

/** Las fases de una persona (por defecto, las mías): alimentan «Mi trabajo» y el detalle de Indicadores. */
export const useFasesDe = (responsableId?: number, incluirFinalizadas = true) =>
  useQuery({
    queryKey: ['misfases', responsableId ?? 'yo', incluirFinalizadas],
    queryFn: () => api<Fase[]>(`/api/fases${aQuery({ responsableId, incluirFinalizadas })}`),
  })

/** Todo lo que cambia al tocar una fase: la lista del RQ, el resumen (avance), «Mi trabajo», indicadores y la bandeja del coordinador. */
function useRefrescarFases() {
  const qc = useQueryClient()
  return (rqId: number) => {
    for (const k of ['fases', 'misfases', 'rqs', 'tablero', 'kpis', 'atencion']) void qc.invalidateQueries({ queryKey: [k] })
    void qc.invalidateQueries({ queryKey: ['rq', rqId] })
    void qc.invalidateQueries({ queryKey: ['historial', rqId] })
  }
}

export function useFaseAcciones(rqId: number) {
  const refrescar = useRefrescarFases()
  const ok = () => refrescar(rqId)
  return {
    crear: useMutation({
      mutationFn: (b: { titulo: string; herramientaId?: number | null }) => api<Fase>(`/api/rqs/${rqId}/fases`, { body: b }),
      onSuccess: ok,
    }),
    actualizar: useMutation({
      mutationFn: ({ id, ...b }: { id: number; titulo: string; herramientaId?: number | null }) => api<Fase>(`/api/rqs/${rqId}/fases/${id}`, { method: 'PUT', body: b }),
      onSuccess: ok,
    }),
    asignar: useMutation({
      mutationFn: ({ id, ...b }: { id: number; responsableId: number | null; fechaInicio?: string | null; fechaFin?: string | null }) =>
        api<Fase>(`/api/rqs/${rqId}/fases/${id}/asignacion`, { method: 'PUT', body: b }),
      onSuccess: ok,
    }),
    mover: useMutation({
      mutationFn: ({ id, estado }: { id: number; estado: EstadoFase }) => api<Fase>(`/api/rqs/${rqId}/fases/${id}/estado`, { body: { estado } }),
      onSuccess: ok,
    }),
    eliminar: useMutation({ mutationFn: (id: number) => api<void>(`/api/rqs/${rqId}/fases/${id}`, { method: 'DELETE' }), onSuccess: ok }),
  }
}

// ---------------------------------------------------------------- soportes

export interface ParamsSoportes {
  usuarioId?: number
  desde?: string
  hasta?: string
  abiertos?: boolean
  limite?: number
}

export const useSoportes = (p: ParamsSoportes, activo = true) =>
  useQuery({ queryKey: ['soportes', p], queryFn: () => api<Soporte[]>(`/api/soportes${aQuery({ ...p })}`), enabled: activo })

export interface CuerpoSoporte {
  titulo: string
  clienteId?: number | null
  herramientaId?: number | null
  nota?: string | null
  terminado?: boolean
  minutos?: number
}

export function useSoporteAcciones() {
  const qc = useQueryClient()
  const ok = () => {
    for (const k of ['soportes', 'kpis']) void qc.invalidateQueries({ queryKey: [k] })
  }
  return {
    crear: useMutation({ mutationFn: (b: CuerpoSoporte) => api<Soporte>('/api/soportes', { body: b }), onSuccess: ok }),
    cerrar: useMutation({ mutationFn: ({ id, minutos }: { id: number; minutos?: number }) => api<Soporte>(`/api/soportes/${id}/cerrar`, { body: { minutos } }), onSuccess: ok }),
    actualizar: useMutation({
      mutationFn: ({ id, ...b }: { id: number } & CuerpoSoporte) => api<Soporte>(`/api/soportes/${id}`, { method: 'PUT', body: b }),
      onSuccess: ok,
    }),
    eliminar: useMutation({ mutationFn: (id: number) => api<void>(`/api/soportes/${id}`, { method: 'DELETE' }), onSuccess: ok }),
    /** Sube (o reemplaza) la imagen del correo que concluye el soporte. */
    subirEvidencia: useMutation({
      mutationFn: ({ id, imagen }: { id: number; imagen: Blob }) => {
        const form = new FormData()
        form.append('archivo', new File([imagen], 'correo-cierre.jpg', { type: 'image/jpeg' }))
        return api<Soporte>(`/api/soportes/${id}/evidencia`, { form })
      },
      onSuccess: ok,
    }),
    /** Avisa a coordinadores y administradores (campana) de que la persona está atascada con este soporte. */
    pedirAyuda: useMutation({
      mutationFn: ({ id, mensaje }: { id: number; mensaje?: string }) => api<{ avisados: number }>(`/api/soportes/${id}/ayuda`, { body: { mensaje: mensaje || undefined } }),
    }),
  }
}

// ---------------------------------------------------------------- bandeja «Por atender» (coordinador / administrador)

/** Se consulta cada minuto y se refresca al instante cuando llega un evento en vivo (ver EnVivo). */
export const useAtencion = (activo: boolean) =>
  useQuery({ queryKey: ['atencion'], queryFn: () => api<Atencion>('/api/atencion'), enabled: activo, staleTime: 30_000, refetchInterval: 60_000 })
