import { useActualizarRq } from '../api/hooks'
import type { RqResumen } from '../api/tipos'
import { mensajeDeError, toast } from '../ui/toast'

/** Cambia solo las fechas de un RQ (arrastrar en calendario/cronograma). Devuelve true si se guardó. */
export function useReprogramar() {
  const actualizar = useActualizarRq()
  return async (rq: RqResumen, fechaInicio: string | null, fechaFin: string | null): Promise<boolean> => {
    try {
      await actualizar.mutateAsync({
        id: rq.id,
        version: rq.version,
        titulo: rq.titulo,
        clienteId: rq.cliente?.id ?? null,
        herramientaIds: rq.herramientas.map((h) => h.id),
        fechaInicio,
        fechaFin,
      })
      return true
    } catch (e) {
      toast.error(mensajeDeError(e))
      return false
    }
  }
}
