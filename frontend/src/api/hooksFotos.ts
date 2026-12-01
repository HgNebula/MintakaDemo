import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './cliente'

/** Mapa usuarioId → dirección de su foto (solo quienes tienen). Un único dato compartido por todas las pantallas; se renueva cada minuto. */
export const useFotos = () =>
  useQuery({
    queryKey: ['fotos'],
    queryFn: async () => (await api<{ fotos: Record<string, string> }>('/api/usuarios/fotos')).fotos,
    staleTime: 60_000,
  })

export function useCambiarFoto() {
  const qc = useQueryClient()
  const ok = () => void qc.invalidateQueries({ queryKey: ['fotos'] })
  return {
    subir: useMutation({
      mutationFn: (foto: Blob) => {
        const form = new FormData()
        form.append('archivo', new File([foto], 'foto.jpg', { type: 'image/jpeg' }))
        return api<{ url: string }>('/api/usuarios/yo/foto', { form })
      },
      onSuccess: ok,
    }),
    quitar: useMutation({ mutationFn: () => api<void>('/api/usuarios/yo/foto', { method: 'DELETE' }), onSuccess: ok }),
  }
}
